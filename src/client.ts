import { AsyncQueue, deferred } from "./async-queue.js";
import { iterateSse } from "./sse.js";
import type {
  Chat,
  ChatFile,
  ChatInput,
  ChatResult,
  ChatStreamPart,
  ChatStreamResult,
  CreateChatInput,
  CreateGobhiOptions,
  CreateStreamTokenInput,
  DownloadFileInput,
  DownloadFileResult,
  GetChatInput,
  GobhiCapabilities,
  GobhiClientTool,
  ListAgentChatsInput,
  ListChatsInput,
  ListMessagesInput,
  Message,
  StreamToken,
  SubmitToolResultInput,
  ToolRequest,
  UploadFileInput,
} from "./types.js";

function uniqueIds(ids: string[]) {
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
}

/** `platform.model` picks one. `platform.models` is the allowed list. */
function resolveModelChoice(input: ChatInput): {
  model?: string;
  platformModels?: string[];
} {
  const models = uniqueIds(input.platform?.models ?? []);
  const model = input.platform?.model?.trim() || undefined;
  if (models.length > 0 && model && !models.includes(model)) {
    throw new GobhiError("platform.model must be one of platform.models");
  }
  if (models.length > 0) {
    return { model, platformModels: models };
  }
  if (model) return { model, platformModels: [model] };
  return {};
}

export class GobhiError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly body?: unknown;

  constructor(
    message: string,
    options?: { status?: number; code?: string; body?: unknown },
  ) {
    super(message);
    this.name = "GobhiError";
    this.status = options?.status;
    this.code = options?.code;
    this.body = options?.body;
  }
}

function encodeChatFilePath(path: string) {
  return path
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export class GobhiClient {
  private readonly apiKey: string;
  private readonly baseURL: string;
  private readonly fetchImpl: typeof fetch;

  private authHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
    };
    if (this.apiKey.startsWith("gb_agent_")) {
      headers["gobhi-agent-api-key"] = this.apiKey;
    }
    return headers;
  }

  constructor(options: CreateGobhiOptions) {
    if (!options.apiKey?.trim()) {
      throw new GobhiError("apiKey is required");
    }
    this.apiKey = options.apiKey.trim();
    this.baseURL = (options.baseURL ?? "https://www.gobhi.tech").replace(
      /\/$/,
      "",
    );
    this.fetchImpl = options.fetch ?? fetch;
  }

  // —— Chat invoke (SSE) ————————————————————————————————————————————————

  /**
   * Send a message to an agent (AI SDK `streamText`-style).
   *
   * Returns immediately with streams; `await` the result for
   * `{ text, chatId, runId }` when the run finishes.
   *
   * ```ts
   * const result = gobhi.chat({ agent, endUserId, message });
   * for await (const delta of result.textStream) process.stdout.write(delta);
   * const { chatId, runId, text } = await result;
   * ```
   */
  chat(input: ChatInput): ChatStreamResult {
    const agent = input.agent?.trim();
    if (!agent) throw new GobhiError("agent is required");
    if (!input.endUserId?.trim()) throw new GobhiError("endUserId is required");
    if (!input.message?.trim()) throw new GobhiError("message is required");

    const toolMap = input.tools ?? {};
    const body = this.buildInvokeBody(input, toolMap);

    const textQueue = new AsyncQueue<string>();
    const fullQueue = new AsyncQueue<ChatStreamPart>();
    const final = deferred<ChatResult>();
    const chatIdDeferred = deferred<string>();
    const runIdDeferred = deferred<string>();
    // Prevent unhandledrejections when callers never subscribe to a stream /
    // id promise (e.g. only `await result`, or the reverse).
    void chatIdDeferred.promise.catch(() => {});
    void runIdDeferred.promise.catch(() => {});
    void final.promise.catch(() => {});

    let chatIdResolved = false;
    let runIdResolved = false;
    if (input.chatId?.trim()) {
      chatIdDeferred.resolve(input.chatId.trim());
      chatIdResolved = true;
    }

    const failAll = (error: unknown) => {
      textQueue.fail(error);
      fullQueue.fail(error);
      final.reject(error);
      if (!chatIdResolved) chatIdDeferred.reject(error);
      if (!runIdResolved) runIdDeferred.reject(error);
    };

    const settleChatId = (id: string) => {
      if (!id || chatIdResolved) return;
      chatIdResolved = true;
      chatIdDeferred.resolve(id);
    };

    const settleRunId = (id: string) => {
      if (!id || runIdResolved) return;
      runIdResolved = true;
      runIdDeferred.resolve(id);
    };

    void (async () => {
      let chatId = input.chatId?.trim() ?? "";
      let runId = "";
      let text = "";
      let sawTextDelta = false;
      const pendingToolPosts = new Set<Promise<void>>();

      try {
        const response = await this.fetchImpl(
          `${this.baseURL}/v1/agents/${encodeURIComponent(agent)}/chat?stream=1`,
          {
            method: "POST",
            headers: {
              ...this.authHeaders(),
              "Content-Type": "application/json",
              Accept: "text/event-stream",
            },
            body: JSON.stringify(body),
            signal: input.signal,
          },
        );

        if (!response.ok) {
          throw await this.errorFromResponse(response, "Chat request failed");
        }
        if (!response.body) {
          throw new GobhiError("Chat response missing body stream");
        }

        for await (const evt of iterateSse(response.body, input.signal)) {
          if (evt.event === "chat") {
            const data = evt.data as { chat_id?: string };
            if (data.chat_id) {
              chatId = data.chat_id;
              settleChatId(chatId);
              fullQueue.push({ type: "chat", chatId });
            }
            continue;
          }
          if (evt.event === "run") {
            const data = evt.data as { run_id?: string };
            if (data.run_id) {
              runId = data.run_id;
              settleRunId(runId);
              fullQueue.push({ type: "run", runId });
            }
            continue;
          }
          if (evt.event === "message.delta") {
            const data = evt.data as { delta?: string; text?: string };
            const chunk = data.delta ?? data.text ?? "";
            if (chunk) {
              sawTextDelta = true;
              text += chunk;
              textQueue.push(chunk);
              fullQueue.push({ type: "text-delta", textDelta: chunk });
            }
            continue;
          }
          if (evt.event === "message.completed") {
            const data = evt.data as { content?: string; text?: string };
            const full = data.content ?? data.text;
            if (typeof full === "string" && full.length > 0) {
              // Prefer streamed deltas; only emit once if the API sent a single completed payload.
              if (!sawTextDelta) {
                text = full;
                textQueue.push(full);
                fullQueue.push({ type: "text-delta", textDelta: full });
              } else {
                text = full;
              }
            }
            continue;
          }
          if (evt.event === "tool.started") {
            const data = evt.data as {
              tool?: string;
              idempotency_key?: string;
              arguments?: unknown;
            };
            const name = data.tool;
            const idempotencyKey = data.idempotency_key;
            if (!name || !idempotencyKey) continue;

            fullQueue.push({
              type: "tool-started",
              tool: name,
              arguments: data.arguments ?? {},
              idempotencyKey,
              runId,
            });

            // Client tools run here. Platform and webhook tools are executed
            // by Gobhi; we still surface them so callers can show the step.
            if (!(name in toolMap)) continue;
            if (!runId) {
              throw new GobhiError(
                `tool.started for ${name} before run id was received`,
              );
            }

            const post = this.handleClientTool({
              name,
              arguments: data.arguments ?? {},
              runId,
              idempotencyKey,
              toolMap,
              onToolRequest: input.onToolRequest,
              signal: input.signal,
            });
            pendingToolPosts.add(post);
            void post.finally(() => pendingToolPosts.delete(post));
            continue;
          }
          if (evt.event === "tool.completed") {
            const data = evt.data as {
              tool?: string;
              idempotency_key?: string;
              output?: unknown;
              error?: unknown;
            };
            if (!data.idempotency_key) continue;
            fullQueue.push({
              type: "tool-completed",
              tool: data.tool ?? "",
              idempotencyKey: data.idempotency_key,
              ...(data.output !== undefined ? { output: data.output } : {}),
              ...(typeof data.error === "string" ? { error: data.error } : {}),
            });
            continue;
          }
          if (evt.event === "run.failed") {
            await Promise.allSettled([...pendingToolPosts]);
            const data = evt.data as { error?: string; message?: string };
            throw new GobhiError(data.error ?? data.message ?? "Run failed", {
              code: "run_failed",
              body: evt.data,
            });
          }
          if (evt.event === "run.completed") {
            await Promise.allSettled([...pendingToolPosts]);
            break;
          }
        }

        await Promise.allSettled([...pendingToolPosts]);

        if (!chatId || !runId) {
          throw new GobhiError("Chat stream ended without chat_id/run_id");
        }

        settleChatId(chatId);
        settleRunId(runId);

        const result: ChatResult = { text, chatId, runId };
        fullQueue.push({ type: "finish", ...result });
        textQueue.end();
        fullQueue.end();
        final.resolve(result);
      } catch (error) {
        const err =
          error instanceof Error ? error : new GobhiError(String(error));
        failAll(err);
      }
    })();

    const textPromise = final.promise.then((r) => r.text);
    // Same guard as above: a failed run must not crash callers that only read `fullStream`.
    void textPromise.catch(() => {});

    const result: ChatStreamResult = {
      textStream: textQueue,
      fullStream: fullQueue,
      text: textPromise,
      chatId: chatIdDeferred.promise,
      runId: runIdDeferred.promise,
      then(onfulfilled, onrejected) {
        return final.promise.then(onfulfilled, onrejected);
      },
    };
    return result;
  }

  // —— Chats ——————————————————————————————————————————————————————————————

  /** List chats for an end user across agents. Prefer `listAgentChats` when possible. */
  async listChats(input: ListChatsInput = {}): Promise<{ chats: Chat[] }> {
    const params = new URLSearchParams();
    if (input.endUserId) params.set("end_user_id", input.endUserId);
    const qs = params.toString();
    return this.requestJson(`/v1/chats${qs ? `?${qs}` : ""}`, {
      signal: input.signal,
    });
  }

  /** Cursor-paginated chats for one agent + end user. */
  async listAgentChats(
    input: ListAgentChatsInput,
  ): Promise<{ chats: Chat[]; next_cursor: string | null }> {
    const agent = input.agent?.trim();
    if (!agent) throw new GobhiError("agent is required");
    if (!input.endUserId?.trim()) throw new GobhiError("endUserId is required");

    const params = new URLSearchParams({
      end_user_id: input.endUserId,
    });
    if (input.status) params.set("status", input.status);
    if (input.limit !== undefined) params.set("limit", String(input.limit));
    if (input.cursor) params.set("cursor", input.cursor);

    return this.requestJson(
      `/v1/agents/${encodeURIComponent(agent)}/chats?${params}`,
      { signal: input.signal },
    );
  }

  /** Create an empty chat (useful before uploading files). */
  async createChat(input: CreateChatInput): Promise<{ chat: Chat }> {
    const agent = input.agent?.trim();
    if (!agent) throw new GobhiError("agent is required");
    if (!input.endUserId?.trim()) throw new GobhiError("endUserId is required");

    return this.requestJson("/v1/chats", {
      method: "POST",
      body: {
        agent_id: agent,
        end_user_id: input.endUserId,
        ...(input.title ? { title: input.title } : {}),
      },
      signal: input.signal,
    });
  }

  /** Retrieve chat metadata; optionally include the first message page. */
  async getChat(input: GetChatInput): Promise<{
    chat: Chat;
    messages?: Message[];
    next_cursor?: string | null;
  }> {
    const chatId = input.chatId?.trim();
    if (!chatId) throw new GobhiError("chatId is required");

    const params = new URLSearchParams();
    if (input.includeMessages) {
      params.set("include", "messages");
      if (input.limit !== undefined) params.set("limit", String(input.limit));
    }
    const qs = params.toString();
    return this.requestJson(
      `/v1/chats/${encodeURIComponent(chatId)}${qs ? `?${qs}` : ""}`,
      { signal: input.signal },
    );
  }

  /** Cursor-paginated messages for a chat. */
  async listMessages(
    input: ListMessagesInput,
  ): Promise<{ messages: Message[]; next_cursor: string | null }> {
    const chatId = input.chatId?.trim();
    if (!chatId) throw new GobhiError("chatId is required");

    const params = new URLSearchParams();
    if (input.limit !== undefined) params.set("limit", String(input.limit));
    if (input.cursor) params.set("cursor", input.cursor);
    if (input.order) params.set("order", input.order);
    const qs = params.toString();

    return this.requestJson(
      `/v1/chats/${encodeURIComponent(chatId)}/messages${qs ? `?${qs}` : ""}`,
      { signal: input.signal },
    );
  }

  async archiveChat(
    chatId: string,
    options?: { signal?: AbortSignal },
  ): Promise<{ chat: Chat }> {
    const id = chatId?.trim();
    if (!id) throw new GobhiError("chatId is required");
    return this.requestJson(`/v1/chats/${encodeURIComponent(id)}/archive`, {
      method: "POST",
      signal: options?.signal,
    });
  }

  async unarchiveChat(
    chatId: string,
    options?: { signal?: AbortSignal },
  ): Promise<{ chat: Chat }> {
    const id = chatId?.trim();
    if (!id) throw new GobhiError("chatId is required");
    return this.requestJson(`/v1/chats/${encodeURIComponent(id)}/unarchive`, {
      method: "POST",
      signal: options?.signal,
    });
  }

  // —— Files ———————————————————————————————————————————————————————————————

  async listFiles(
    chatId: string,
    options?: { signal?: AbortSignal },
  ): Promise<{ files: ChatFile[] }> {
    const id = chatId?.trim();
    if (!id) throw new GobhiError("chatId is required");
    return this.requestJson(`/v1/chats/${encodeURIComponent(id)}/files`, {
      signal: options?.signal,
    });
  }

  /** Upload raw bytes to a chat path (max 25MB on the API). */
  async uploadFile(input: UploadFileInput): Promise<{ file: ChatFile }> {
    const chatId = input.chatId?.trim();
    const path = input.path?.trim();
    if (!chatId) throw new GobhiError("chatId is required");
    if (!path) throw new GobhiError("path is required");

    const response = await this.fetchImpl(
      `${this.baseURL}/v1/chats/${encodeURIComponent(chatId)}/files/${encodeChatFilePath(path)}`,
      {
        method: "PUT",
        headers: {
          ...this.authHeaders(),
          "Content-Type": input.contentType ?? "application/octet-stream",
        },
        body: input.body,
        signal: input.signal,
      },
    );

    if (!response.ok) {
      throw await this.errorFromResponse(response, "Upload failed");
    }
    return (await response.json()) as { file: ChatFile };
  }

  async downloadFile(input: DownloadFileInput): Promise<DownloadFileResult> {
    const chatId = input.chatId?.trim();
    const path = input.path?.trim();
    if (!chatId) throw new GobhiError("chatId is required");
    if (!path) throw new GobhiError("path is required");

    const response = await this.fetchImpl(
      `${this.baseURL}/v1/chats/${encodeURIComponent(chatId)}/files/${encodeChatFilePath(path)}`,
      {
        method: "GET",
        headers: this.authHeaders(),
        signal: input.signal,
      },
    );

    if (!response.ok) {
      throw await this.errorFromResponse(response, "Download failed");
    }

    const buffer = new Uint8Array(await response.arrayBuffer());
    const disposition = response.headers.get("Content-Disposition");
    const filenameMatch = disposition?.match(/filename="([^"]+)"/);
    const lengthHeader = response.headers.get("Content-Length");

    return {
      bytes: buffer,
      contentType:
        response.headers.get("Content-Type") ?? "application/octet-stream",
      contentLength: lengthHeader ? Number(lengthHeader) : buffer.byteLength,
      filename: filenameMatch?.[1] ?? path.split("/").pop() ?? null,
    };
  }

  // —— Tokens / tool results ———————————————————————————————————————————————

  /** Mint a short-lived stream token for end-user clients. */
  async createStreamToken(input: CreateStreamTokenInput): Promise<StreamToken> {
    if (!input.chatId?.trim()) throw new GobhiError("chatId is required");
    if (!input.endUserId?.trim()) throw new GobhiError("endUserId is required");

    return this.requestJson("/v1/stream-tokens", {
      method: "POST",
      body: {
        chat_id: input.chatId,
        end_user_id: input.endUserId,
      },
      signal: input.signal,
    });
  }

  /** Post a client/HITL or async webhook tool result into an active run. */
  async submitToolResult(input: SubmitToolResultInput): Promise<unknown> {
    if (!input.runId?.trim()) throw new GobhiError("runId is required");
    if (!input.idempotencyKey?.trim()) {
      throw new GobhiError("idempotencyKey is required");
    }
    return this.requestJson("/v1/tool-results", {
      method: "POST",
      body: {
        run_id: input.runId,
        idempotency_key: input.idempotencyKey,
        output: input.output,
      },
      signal: input.signal,
    });
  }

  // —— Internals ———————————————————————————————————————————————————————————

  private async requestJson<T>(
    path: string,
    options?: {
      method?: string;
      body?: unknown;
      signal?: AbortSignal;
      headers?: Record<string, string>;
    },
  ): Promise<T> {
    const response = await this.fetchImpl(`${this.baseURL}${path}`, {
      method: options?.method ?? "GET",
      headers: {
        ...this.authHeaders(),
        Accept: "application/json",
        ...(options?.body !== undefined
          ? { "Content-Type": "application/json" }
          : {}),
        ...options?.headers,
      },
      body:
        options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options?.signal,
    });

    if (!response.ok) {
      throw await this.errorFromResponse(response, `Request failed (${path})`);
    }

    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  private async errorFromResponse(response: Response, fallback: string) {
    let errBody: unknown;
    try {
      errBody = await response.json();
    } catch {
      errBody = await response.text().catch(() => undefined);
    }
    const message =
      typeof errBody === "object" &&
      errBody &&
      "error" in errBody &&
      typeof (errBody as { error?: { message?: string } }).error?.message ===
        "string"
        ? (errBody as { error: { message: string } }).error.message
        : `${fallback} (${response.status})`;
    return new GobhiError(message, {
      status: response.status,
      body: errBody,
    });
  }

  private buildInvokeBody(
    input: ChatInput,
    toolMap: Record<string, GobhiClientTool>,
  ) {
    const choice = resolveModelChoice(input);
    const capabilities = this.mergeCapabilities(
      input.capabilities,
      uniqueIds(input.platform?.tools ?? []),
      choice.platformModels,
    );

    const tools = Object.entries(toolMap).map(([name, tool]) => ({
      name,
      description: tool.description,
      parameters: tool.parameters,
      execution: "client" as const,
    }));

    return {
      message: input.message,
      end_user_id: input.endUserId,
      ...(input.chatId ? { chat_id: input.chatId } : {}),
      ...(choice.model ? { model: choice.model } : {}),
      ...(input.systemPrompt ? { system_prompt: input.systemPrompt } : {}),
      ...(input.mode ? { mode: input.mode } : {}),
      ...(capabilities ? { capabilities } : {}),
      ...(tools.length > 0 ? { tools } : {}),
      ...(input.attachments?.length
        ? {
            attachments: input.attachments.map((a) => ({
              path: a.path,
              ...(a.contentType ? { content_type: a.contentType } : {}),
            })),
          }
        : {}),
    };
  }

  private mergeCapabilities(
    capabilities: GobhiCapabilities | undefined,
    platformTools: string[],
    platformModels: string[] | undefined,
  ): GobhiCapabilities | undefined {
    if (!capabilities && platformTools.length === 0 && !platformModels) {
      return undefined;
    }
    return {
      ...capabilities,
      ...(platformModels ? { platform_models: platformModels } : {}),
      ...(platformTools.length
        ? {
            platform_tools: uniqueIds([
              ...(capabilities?.platform_tools ?? []),
              ...platformTools,
            ]),
          }
        : {}),
    };
  }

  private async handleClientTool(input: {
    name: string;
    arguments: unknown;
    runId: string;
    idempotencyKey: string;
    toolMap: Record<string, GobhiClientTool>;
    onToolRequest?: (req: ToolRequest) => Promise<unknown>;
    signal?: AbortSignal;
  }) {
    const def = input.toolMap[input.name];
    const req: ToolRequest = {
      name: input.name,
      arguments: input.arguments,
      runId: input.runId,
      idempotencyKey: input.idempotencyKey,
    };

    let output: unknown;
    if (def?.execute) {
      const args =
        input.arguments &&
        typeof input.arguments === "object" &&
        !Array.isArray(input.arguments)
          ? (input.arguments as Record<string, unknown>)
          : {};
      output = await def.execute(args);
    } else if (input.onToolRequest) {
      output = await input.onToolRequest(req);
    } else {
      throw new GobhiError(
        `Client tool "${input.name}" has no execute handler and onToolRequest was not provided`,
      );
    }

    await this.submitToolResult({
      runId: input.runId,
      idempotencyKey: input.idempotencyKey,
      output,
      signal: input.signal,
    });
  }
}

export function createGobhi(options: CreateGobhiOptions) {
  return new GobhiClient(options);
}
