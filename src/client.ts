import { AsyncQueue, deferred } from "./async-queue.js";
import { iterateSse } from "./sse.js";
import type {
  Chat,
  ChatFile,
  ChatInput,
  ChatResult,
  ChatStreamPart,
  ChatStreamResult,
  ChooseAnswer,
  ChooseInput,
  CompletionInput,
  CompletionResult,
  CompletionStreamPart,
  CompletionStreamResult,
  CompletionUsage,
  CreateChatInput,
  DecisionResult,
  CreateGobhiOptions,
  CreateStreamTokenInput,
  DownloadFileInput,
  DownloadFileResult,
  GetChatInput,
  GobhiCapabilities,
  GobhiClientTool,
  GobhiModel,
  GobhiModelSettings,
  GobhiModelSettingsPayload,
  ListAgentChatsInput,
  ListChatsInput,
  ListMessagesInput,
  ListModelsInput,
  Message,
  ScoreAnswer,
  ScoreInput,
  StreamToken,
  SubmitToolResultInput,
  ToolRequest,
  UploadFileInput,
  YesOrNoAnswer,
  YesOrNoInput,
} from "./types.js";

function uniqueIds(ids: string[]) {
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
}

/** `platform.model` picks one. `platform.models` is the allowed list. */
function resolveModelChoice(input: Pick<ChatInput, "platform">): {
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

function settingsPayload(
  settings: GobhiModelSettings,
): GobhiModelSettingsPayload {
  return {
    ...(settings.reasoning !== undefined
      ? { reasoning: settings.reasoning }
      : {}),
    ...(settings.temperature !== undefined
      ? { temperature: settings.temperature }
      : {}),
    ...(settings.topP !== undefined ? { top_p: settings.topP } : {}),
    ...(settings.maxOutputTokens !== undefined
      ? { max_output_tokens: settings.maxOutputTokens }
      : {}),
  };
}

/** `platform.settings` / `platform.modelSettings` as `capabilities.model_settings`. */
function resolveModelSettings(
  input: Pick<ChatInput, "platform">,
  platformModels: string[] | undefined,
): GobhiCapabilities["model_settings"] {
  const defaults = input.platform?.settings;
  const perModel = Object.entries(input.platform?.modelSettings ?? {});
  if (!defaults && perModel.length === 0) return undefined;

  const models: Record<string, GobhiModelSettingsPayload> = {};
  for (const [rawId, settings] of perModel) {
    const id = rawId.trim();
    if (platformModels && !platformModels.includes(id)) {
      throw new GobhiError(
        `platform.modelSettings key "${id}" must be one of platform.models`,
      );
    }
    models[id] = settingsPayload(settings);
  }
  return {
    ...(defaults ? { default: settingsPayload(defaults) } : {}),
    ...(perModel.length > 0 ? { models } : {}),
  };
}

type UsagePayload = {
  input_tokens?: number;
  output_tokens?: number;
  reasoning_tokens?: number;
  cached_input_tokens?: number;
  cost_usd?: number | null;
};

function usageFrom(usage: UsagePayload): CompletionUsage {
  return {
    inputTokens: usage.input_tokens ?? 0,
    outputTokens: usage.output_tokens ?? 0,
    reasoningTokens: usage.reasoning_tokens ?? 0,
    cachedInputTokens: usage.cached_input_tokens ?? 0,
    costUsd: usage.cost_usd ?? null,
  };
}

type RunOutcome = {
  text: string;
  /** Empty for completions. */
  chatId: string;
  runId: string;
  model: string | null;
  finishReason: string | null;
  usage: CompletionUsage | null;
};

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

  /** Gobhi-hosted chat models and the settings each one accepts. */
  readonly models = {
    /** `GET /v1/models`. Works with an agent key or a stream token. */
    list: (input: ListModelsInput = {}): Promise<{ models: GobhiModel[] }> => {
      const params = new URLSearchParams();
      if (input.provider?.trim()) params.set("provider", input.provider.trim());
      const qs = params.toString();
      return this.requestJson(`/v1/models${qs ? `?${qs}` : ""}`, {
        signal: input.signal,
      });
    },
  };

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
    const run = this.streamRun<ChatResult>({
      path: `/v1/agents/${encodeURIComponent(agent)}/chat?stream=1`,
      body: this.buildInvokeBody(input, toolMap),
      label: "Chat",
      toolMap,
      onToolRequest: input.onToolRequest,
      signal: input.signal,
      chatId: input.chatId?.trim(),
      finish: (outcome) => {
        if (!outcome.chatId) {
          throw new GobhiError("Chat stream ended without chat_id/run_id");
        }
        const result: ChatResult = {
          text: outcome.text,
          chatId: outcome.chatId,
          runId: outcome.runId,
        };
        return { result, part: { type: "finish", ...result } };
      },
    });

    return {
      textStream: run.textStream,
      reasoningStream: run.reasoningStream,
      fullStream: run.fullStream as AsyncIterable<ChatStreamPart>,
      text: run.text,
      chatId: run.chatId,
      runId: run.runId,
      then: run.then,
    };
  }

  // —— Completions and decisions ———————————————————————————————————————————

  /** One-off generations with no chat. They show up in analytics as single messages. */
  readonly completions = {
    /**
     * `POST /v1/agents/{agent}/completions` with the agent's models,
     * settings and tools. Stream like `chat()`, or just `await` it.
     *
     * ```ts
     * const { text, usage } = await gobhi.completions.create({ agent, prompt });
     * ```
     */
    create: (input: CompletionInput): CompletionStreamResult => {
      const agent = input.agent?.trim();
      if (!agent) throw new GobhiError("agent is required");
      const hasPrompt = Boolean(input.prompt?.trim());
      const hasMessages = Boolean(input.messages?.length);
      if (hasPrompt === hasMessages) {
        throw new GobhiError("Send either prompt or messages");
      }

      const toolMap = input.tools ?? {};
      const run = this.streamRun<CompletionResult>({
        path: `/v1/agents/${encodeURIComponent(agent)}/completions?stream=1`,
        body: {
          ...(hasPrompt ? { prompt: input.prompt } : {}),
          ...(hasMessages ? { messages: input.messages } : {}),
          ...(input.endUserId?.trim()
            ? { end_user_id: input.endUserId.trim() }
            : {}),
          ...(input.metadata ? { metadata: input.metadata } : {}),
          ...this.buildRunOptions(input, toolMap),
        },
        label: "Completion",
        toolMap,
        onToolRequest: input.onToolRequest,
        signal: input.signal,
        finish: (outcome) => {
          const result: CompletionResult = {
            text: outcome.text,
            runId: outcome.runId,
            model: outcome.model,
            finishReason: outcome.finishReason,
            usage: outcome.usage,
          };
          return { result, part: { type: "finish", ...result } };
        },
      });

      return {
        textStream: run.textStream,
        reasoningStream: run.reasoningStream,
        fullStream: run.fullStream as AsyncIterable<CompletionStreamPart>,
        text: run.text,
        runId: run.runId,
        then: run.then,
      };
    },
  };

  /** Fast structured answers from a decision model, billed to the agent's project. */
  readonly decisions = {
    /** Probability that the answer is yes. */
    yesOrNo: (input: YesOrNoInput): Promise<DecisionResult<YesOrNoAnswer>> =>
      this.decide(input, {
        type: "yes_or_no",
        ...(input.yesMeans ? { yes_means: input.yesMeans } : {}),
        ...(input.noMeans ? { no_means: input.noMeans } : {}),
      }),
    /** Pick one option by name. */
    choose: (input: ChooseInput): Promise<DecisionResult<ChooseAnswer>> =>
      this.decide(input, { type: "choose", options: input.options }),
    /** Weighted score across ordered levels. */
    score: (input: ScoreInput): Promise<DecisionResult<ScoreAnswer>> =>
      this.decide(input, { type: "score", levels: input.levels }),
  };

  // —— Chats ——————————————————————————————————————————————————————————————

  /** List chats for an end user. Pass `agent` when using a platform secret. */
  async listChats(input: ListChatsInput = {}): Promise<{ chats: Chat[] }> {
    const params = new URLSearchParams();
    if (input.agent?.trim()) params.set("agent_id", input.agent.trim());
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
    if (input.agent?.trim()) params.set("agent_id", input.agent.trim());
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
    if (input.agent?.trim()) params.set("agent_id", input.agent.trim());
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
    options?: { agent?: string; signal?: AbortSignal },
  ): Promise<{ chat: Chat }> {
    const id = chatId?.trim();
    if (!id) throw new GobhiError("chatId is required");
    const agent = options?.agent?.trim();
    const qs = agent ? `?agent_id=${encodeURIComponent(agent)}` : "";
    return this.requestJson(
      `/v1/chats/${encodeURIComponent(id)}/archive${qs}`,
      {
        method: "POST",
        signal: options?.signal,
      },
    );
  }

  async unarchiveChat(
    chatId: string,
    options?: { agent?: string; signal?: AbortSignal },
  ): Promise<{ chat: Chat }> {
    const id = chatId?.trim();
    if (!id) throw new GobhiError("chatId is required");
    const agent = options?.agent?.trim();
    const qs = agent ? `?agent_id=${encodeURIComponent(agent)}` : "";
    return this.requestJson(
      `/v1/chats/${encodeURIComponent(id)}/unarchive${qs}`,
      {
        method: "POST",
        signal: options?.signal,
      },
    );
  }

  // —— Files ———————————————————————————————————————————————————————————————

  async listFiles(
    chatId: string,
    options?: { agent?: string; signal?: AbortSignal },
  ): Promise<{ files: ChatFile[] }> {
    const id = chatId?.trim();
    if (!id) throw new GobhiError("chatId is required");
    const agent = options?.agent?.trim();
    const qs = agent ? `?agent_id=${encodeURIComponent(agent)}` : "";
    return this.requestJson(`/v1/chats/${encodeURIComponent(id)}/files${qs}`, {
      signal: options?.signal,
    });
  }

  /** Upload raw bytes to a chat path (max 25MB on the API). */
  async uploadFile(input: UploadFileInput): Promise<{ file: ChatFile }> {
    const chatId = input.chatId?.trim();
    const path = input.path?.trim();
    if (!chatId) throw new GobhiError("chatId is required");
    if (!path) throw new GobhiError("path is required");
    const agent = input.agent?.trim();
    const qs = agent ? `?agent_id=${encodeURIComponent(agent)}` : "";

    const response = await this.fetchImpl(
      `${this.baseURL}/v1/chats/${encodeURIComponent(chatId)}/files/${encodeChatFilePath(path)}${qs}`,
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
    const agent = input.agent?.trim();
    const qs = agent ? `?agent_id=${encodeURIComponent(agent)}` : "";

    const response = await this.fetchImpl(
      `${this.baseURL}/v1/chats/${encodeURIComponent(chatId)}/files/${encodeChatFilePath(path)}${qs}`,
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
    const agent = input.agent?.trim();

    return this.requestJson("/v1/stream-tokens", {
      method: "POST",
      body: {
        chat_id: input.chatId,
        end_user_id: input.endUserId,
        ...(agent ? { agent_id: agent } : {}),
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

  private async decide<TAnswer>(
    input: YesOrNoInput | ChooseInput | ScoreInput,
    fields: Record<string, unknown> & { type: DecisionResult<TAnswer>["type"] },
  ): Promise<DecisionResult<TAnswer>> {
    const agent = input.agent?.trim();
    if (!agent) throw new GobhiError("agent is required");
    if (!input.question?.trim()) throw new GobhiError("question is required");

    const response = await this.requestJson<{
      id: string;
      type: DecisionResult<TAnswer>["type"];
      model: string;
      answer: TAnswer;
      usage: {
        input_tokens: number;
        output_tokens: number;
        cost_usd: number | null;
      };
    }>(`/v1/agents/${encodeURIComponent(agent)}/decisions`, {
      method: "POST",
      body: {
        ...fields,
        state: input.state,
        question: input.question,
        ...(input.provider ? { provider: input.provider } : {}),
        ...(input.model?.trim() ? { model: input.model.trim() } : {}),
        ...(input.endUserId?.trim()
          ? { end_user_id: input.endUserId.trim() }
          : {}),
      },
      signal: input.signal,
    });
    return {
      runId: response.id,
      type: response.type,
      model: response.model,
      answer: response.answer,
      usage: {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
        costUsd: response.usage.cost_usd,
      },
    };
  }

  /** POST an SSE run (chat or completion) and fan its events out to streams. */
  private streamRun<TResult extends { text: string }>(options: {
    path: string;
    body: unknown;
    label: string;
    toolMap: Record<string, GobhiClientTool>;
    onToolRequest?: (req: ToolRequest) => Promise<unknown>;
    signal?: AbortSignal;
    chatId?: string;
    finish: (outcome: RunOutcome) => {
      result: TResult;
      part: ChatStreamPart | CompletionStreamPart;
    };
  }) {
    const { toolMap, signal } = options;
    const textQueue = new AsyncQueue<string>();
    const reasoningQueue = new AsyncQueue<string>();
    const fullQueue = new AsyncQueue<ChatStreamPart | CompletionStreamPart>();
    const final = deferred<TResult>();
    const chatIdDeferred = deferred<string>();
    const runIdDeferred = deferred<string>();
    // Prevent unhandledrejections when callers never subscribe to a stream /
    // id promise (e.g. only `await result`, or the reverse).
    void chatIdDeferred.promise.catch(() => {});
    void runIdDeferred.promise.catch(() => {});
    void final.promise.catch(() => {});

    let chatIdResolved = false;
    let runIdResolved = false;
    if (options.chatId) {
      chatIdDeferred.resolve(options.chatId);
      chatIdResolved = true;
    }

    const failAll = (error: unknown) => {
      textQueue.fail(error);
      reasoningQueue.fail(error);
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
      let chatId = options.chatId ?? "";
      let runId = "";
      let text = "";
      let sawTextDelta = false;
      let model: string | null = null;
      let finishReason: string | null = null;
      let usage: CompletionUsage | null = null;
      const pendingToolPosts = new Set<Promise<void>>();

      try {
        const response = await this.fetchImpl(
          `${this.baseURL}${options.path}`,
          {
            method: "POST",
            headers: {
              ...this.authHeaders(),
              "Content-Type": "application/json",
              Accept: "text/event-stream",
            },
            body: JSON.stringify(options.body),
            signal,
          },
        );

        if (!response.ok) {
          throw await this.errorFromResponse(
            response,
            `${options.label} request failed`,
          );
        }
        if (!response.body) {
          throw new GobhiError(`${options.label} response missing body stream`);
        }

        for await (const evt of iterateSse(response.body, signal)) {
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
          if (evt.event === "message.reasoning.delta") {
            const data = evt.data as { delta?: string; text?: string };
            const chunk = data.text ?? data.delta ?? "";
            if (chunk) {
              reasoningQueue.push(chunk);
              fullQueue.push({ type: "reasoning-delta", textDelta: chunk });
            }
            continue;
          }
          if (evt.event === "message.completed") {
            const data = evt.data as {
              content?: string;
              text?: string;
              gateway_model?: string;
              finish_reason?: string;
              usage?: UsagePayload;
            };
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
            model = data.gateway_model ?? model;
            finishReason = data.finish_reason ?? finishReason;
            if (data.usage) usage = usageFrom(data.usage);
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
              onToolRequest: options.onToolRequest,
              signal,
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

        if (!runId) {
          throw new GobhiError(
            `${options.label} stream ended without chat_id/run_id`,
          );
        }

        const { result, part } = options.finish({
          text,
          chatId,
          runId,
          model,
          finishReason,
          usage,
        });
        settleChatId(chatId);
        settleRunId(runId);
        fullQueue.push(part);
        textQueue.end();
        reasoningQueue.end();
        fullQueue.end();
        final.resolve(result);
      } catch (error) {
        const err =
          error instanceof Error ? error : new GobhiError(String(error));
        failAll(err);
      }
    })();

    const textPromise = final.promise.then((result) => result.text);
    // Same guard as above: a failed run must not crash callers that only read `fullStream`.
    void textPromise.catch(() => {});
    return {
      textStream: textQueue as AsyncIterable<string>,
      reasoningStream: reasoningQueue as AsyncIterable<string>,
      fullStream: fullQueue as AsyncIterable<
        ChatStreamPart | CompletionStreamPart
      >,
      text: textPromise,
      chatId: chatIdDeferred.promise,
      runId: runIdDeferred.promise,
      then: final.promise.then.bind(final.promise),
    };
  }

  /** Model, prompt, capabilities and client tools shared by chat and completions. */
  private buildRunOptions(
    input: Pick<
      ChatInput,
      "platform" | "capabilities" | "systemPrompt" | "includeReasoning"
    >,
    toolMap: Record<string, GobhiClientTool>,
  ) {
    const choice = resolveModelChoice(input);
    const capabilities = this.mergeCapabilities(
      input.capabilities,
      uniqueIds(input.platform?.tools ?? []),
      choice.platformModels,
      resolveModelSettings(input, choice.platformModels),
    );

    const tools = Object.entries(toolMap).map(([name, tool]) => ({
      name,
      description: tool.description,
      parameters: tool.parameters,
      execution: "client" as const,
    }));

    return {
      ...(choice.model ? { model: choice.model } : {}),
      ...(input.systemPrompt ? { system_prompt: input.systemPrompt } : {}),
      ...(input.includeReasoning ? { include_reasoning: true } : {}),
      ...(capabilities ? { capabilities } : {}),
      ...(tools.length > 0 ? { tools } : {}),
    };
  }

  private buildInvokeBody(
    input: ChatInput,
    toolMap: Record<string, GobhiClientTool>,
  ) {
    return {
      message: input.message,
      end_user_id: input.endUserId,
      ...(input.chatId ? { chat_id: input.chatId } : {}),
      ...(input.mode ? { mode: input.mode } : {}),
      ...this.buildRunOptions(input, toolMap),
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
    modelSettings: GobhiCapabilities["model_settings"],
  ): GobhiCapabilities | undefined {
    if (
      !capabilities &&
      platformTools.length === 0 &&
      !platformModels &&
      !modelSettings
    ) {
      return undefined;
    }
    return {
      ...capabilities,
      ...(platformModels ? { platform_models: platformModels } : {}),
      ...(modelSettings
        ? {
            model_settings: {
              ...capabilities?.model_settings,
              ...modelSettings,
              ...(capabilities?.model_settings?.models || modelSettings.models
                ? {
                    models: {
                      ...capabilities?.model_settings?.models,
                      ...modelSettings.models,
                    },
                  }
                : {}),
            },
          }
        : {}),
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
