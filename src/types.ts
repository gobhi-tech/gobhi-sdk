export type JsonSchema = Record<string, unknown>;

export type GobhiClientTool = {
  description: string;
  parameters: JsonSchema;
  /** Runs in your process when Gobhi emits tool.started. */
  execute?: (args: Record<string, unknown>) => Promise<unknown>;
};

export type GobhiCapabilities = {
  platform_models?: string[];
  platform_tools?: string[];
  drive_quota_mb?: number;
  model_auto_select?: boolean;
  image_generation?: { auto_select: boolean; platform_models: string[] };
  audio_generation?: { auto_select: boolean; platform_models: string[] };
  video_generation?: { auto_select: boolean; platform_models: string[] };
};

export type ToolRequest = {
  name: string;
  arguments: unknown;
  runId: string;
  idempotencyKey: string;
};

/** Gobhi-hosted models and tool ids for this call. Omit to use the agent’s saved set. */
export type GobhiPlatformInput = {
  /** One model. Use `models` to allow several. */
  model?: string;
  /** Models this call may use. */
  models?: string[];
  /** Platform tool ids. */
  tools?: string[];
};

export type ChatInput = {
  agent: string;
  endUserId: string;
  message: string;
  chatId?: string;
  /** Models and platform tool ids. Intersected with the agent’s saved config. */
  platform?: GobhiPlatformInput;
  /** Full capabilities escape hatch (partial patch supported). */
  capabilities?: GobhiCapabilities;
  systemPrompt?: string;
  /** Existing chat file paths to attach (`uploads/a.pdf`). Upload first. */
  attachments?: Array<{ path: string; contentType?: string }>;
  /** Client tools that run in your process. */
  tools?: Record<string, GobhiClientTool>;
  /**
   * Called for client tools without `execute` (HITL / external handlers).
   * Return the tool output to post to Gobhi.
   */
  onToolRequest?: (req: ToolRequest) => Promise<unknown>;
  /**
   * `chat` is the default 20-minute run. `durable` uses a workflow agent
   * where each tool call is a step.
   */
  mode?: "chat" | "durable";
  signal?: AbortSignal;
};

export type ChatResult = {
  text: string;
  chatId: string;
  runId: string;
};

/** Parts yielded by `ChatStreamResult.fullStream` (AI SDK–style). */
export type ChatStreamPart =
  | { type: "chat"; chatId: string }
  | { type: "run"; runId: string }
  | { type: "text-delta"; textDelta: string }
  | {
      type: "tool-started";
      tool: string;
      arguments: unknown;
      idempotencyKey: string;
      runId: string;
    }
  | {
      type: "tool-completed";
      tool: string;
      idempotencyKey: string;
      output?: unknown;
      error?: string;
    }
  | { type: "finish"; text: string; chatId: string; runId: string };

/**
 * Return value of `gobhi.chat()` — stream tokens as they arrive, then
 * `await` for the final `{ text, chatId, runId }` (same as AI SDK `streamText`).
 */
export type ChatStreamResult = PromiseLike<ChatResult> & {
  /** Incremental assistant text (`message.delta`). */
  readonly textStream: AsyncIterable<string>;
  /** Typed run events (chat/run ids, deltas, tools, finish). */
  readonly fullStream: AsyncIterable<ChatStreamPart>;
  /** Final assembled text (resolves when the run completes). */
  readonly text: Promise<string>;
  /** Resolves when the `chat` SSE event arrives (or immediately if `chatId` was passed in). */
  readonly chatId: Promise<string>;
  /** Resolves when the `run` SSE event arrives. */
  readonly runId: Promise<string>;
};

export type CreateGobhiOptions = {
  apiKey: string;
  /** Default https://www.gobhi.tech — override for self-host / staging. */
  baseURL?: string;
  fetch?: typeof fetch;
};

/** Resource types returned by the Gobhi Agent API. */

export type Chat = {
  id: string;
  agent_id: string;
  end_user_id: string;
  title: string | null;
  archived_at: string | null;
  updated_at: string;
  created_at: string;
};

export type MessagePart =
  | { type: "text"; text: string }
  | {
      type: "file";
      uri: string;
      path: string;
      name?: string;
      content_type?: string;
    };

export type Message = {
  id: string;
  chat_id: string;
  role: "user" | "assistant";
  content: string;
  parts: MessagePart[];
  run_id: string | null;
  created_at: string;
};

export type ChatFile = {
  chat_id: string;
  path: string;
  content_type: string;
  size_bytes: number;
  storage_key: string;
  created_at: string;
  uri: string;
};

export type ChatListStatus = "active" | "archived" | "all";

export type ListAgentChatsInput = {
  agent: string;
  endUserId: string;
  status?: ChatListStatus;
  limit?: number;
  cursor?: string;
  signal?: AbortSignal;
};

export type ListChatsInput = {
  endUserId?: string;
  signal?: AbortSignal;
};

export type CreateChatInput = {
  agent: string;
  endUserId: string;
  title?: string;
  signal?: AbortSignal;
};

export type GetChatInput = {
  chatId: string;
  /** When true, includes the first page of messages. */
  includeMessages?: boolean;
  limit?: number;
  signal?: AbortSignal;
};

export type ListMessagesInput = {
  chatId: string;
  limit?: number;
  cursor?: string;
  order?: "asc" | "desc";
  signal?: AbortSignal;
};

export type UploadFileInput = {
  chatId: string;
  /** Chat-relative path, e.g. `uploads/doc.pdf`. */
  path: string;
  body: BodyInit;
  contentType?: string;
  signal?: AbortSignal;
};

export type DownloadFileInput = {
  chatId: string;
  path: string;
  signal?: AbortSignal;
};

export type DownloadFileResult = {
  bytes: Uint8Array;
  contentType: string;
  contentLength: number | null;
  filename: string | null;
};

export type CreateStreamTokenInput = {
  chatId: string;
  endUserId: string;
  signal?: AbortSignal;
};

export type StreamToken = {
  token: string;
  expires_at: string;
  chat_id: string;
};

export type SubmitToolResultInput = {
  runId: string;
  idempotencyKey: string;
  output: unknown;
  signal?: AbortSignal;
};
