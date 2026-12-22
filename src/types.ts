export type JsonSchema = Record<string, unknown>;

export type GobhiClientTool = {
  description: string;
  parameters: JsonSchema;
  /** Runs in your process when Gobhi emits tool.started. */
  execute?: (args: Record<string, unknown>) => Promise<unknown>;
};

/** Reasoning effort. `"none"` turns thinking off where the model allows it. */
export type GobhiReasoning =
  "none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

/**
 * Generation settings for a Gobhi-hosted model. Gobhi adapts them to each
 * model: unsupported levels snap to the nearest one, and unsupported fields
 * are dropped (reported as `run.notice`).
 */
export type GobhiModelSettings = {
  reasoning?: GobhiReasoning;
  /** 0–2. */
  temperature?: number;
  /** 0–1. */
  topP?: number;
  /** Clamped to the model's limit. */
  maxOutputTokens?: number;
};

/** Wire format of `GobhiModelSettings` (snake_case). */
export type GobhiModelSettingsPayload = {
  reasoning?: GobhiReasoning;
  temperature?: number;
  top_p?: number;
  max_output_tokens?: number;
};

export type GobhiCapabilities = {
  platform_models?: string[];
  platform_tools?: string[];
  drive_quota_mb?: number;
  model_auto_select?: boolean;
  image_generation?: { auto_select: boolean; platform_models: string[] };
  audio_generation?: { auto_select: boolean; platform_models: string[] };
  video_generation?: { auto_select: boolean; platform_models: string[] };
  /** `default` applies to every model; `models[id]` overrides it. */
  model_settings?: {
    default?: GobhiModelSettingsPayload;
    models?: Record<string, GobhiModelSettingsPayload>;
  };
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
  /** Settings for every model on this call. Overrides the agent's saved defaults. */
  settings?: GobhiModelSettings;
  /** Settings for one model, keyed by model id. Keys must be in `models` (or `model`). */
  modelSettings?: Record<string, GobhiModelSettings>;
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
  /** Stream the model's reasoning text as `reasoningStream` / `reasoning-delta`. */
  includeReasoning?: boolean;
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
  | { type: "reasoning-delta"; textDelta: string }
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
  /** Reasoning text (`message.reasoning.delta`). Empty unless `includeReasoning` is set. */
  readonly reasoningStream: AsyncIterable<string>;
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
  /** Required when authenticating with the platform secret rather than a `gb_agent_…` key. */
  agent?: string;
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
  /** Optional with a `gb_agent_…` key; required with the platform secret. */
  agent?: string;
  /** When true, includes the first page of messages. */
  includeMessages?: boolean;
  limit?: number;
  signal?: AbortSignal;
};

export type ListMessagesInput = {
  chatId: string;
  /** Optional with a `gb_agent_…` key; required with the platform secret. */
  agent?: string;
  limit?: number;
  cursor?: string;
  order?: "asc" | "desc";
  signal?: AbortSignal;
};

export type UploadFileInput = {
  chatId: string;
  /** Optional with a `gb_agent_…` key; required with the platform secret. */
  agent?: string;
  /** Chat-relative path, e.g. `uploads/doc.pdf`. */
  path: string;
  body: BodyInit;
  contentType?: string;
  signal?: AbortSignal;
};

export type DownloadFileInput = {
  chatId: string;
  /** Optional with a `gb_agent_…` key; required with the platform secret. */
  agent?: string;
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
  /** Optional with a `gb_agent_…` key; required with the platform secret. */
  agent?: string;
  signal?: AbortSignal;
};

export type StreamToken = {
  token: string;
  expires_at: string;
  chat_id: string;
};

export type GobhiModelSupport = {
  /** Levels the model accepts. Empty when reasoning cannot be configured. */
  reasoning: GobhiReasoning[];
  /** True when thinking is only on or off (`"none"` turns it off). */
  thinking_toggle: boolean;
  temperature: boolean;
  top_p: boolean;
  max_output_tokens: number | null;
};

/** One entry from `GET /v1/models`. */
export type GobhiModel = {
  id: string;
  name: string;
  provider: string;
  context_window: number | null;
  max_output_tokens: number | null;
  /** Release time in Unix seconds. */
  released: number | null;
  input_modalities: string[];
  pricing: { input_per_token: number | null; output_per_token: number | null };
  settings: GobhiModelSupport;
};

export type ListModelsInput = {
  /** Provider slug, e.g. `anthropic`. */
  provider?: string;
  signal?: AbortSignal;
};

export type SubmitToolResultInput = {
  runId: string;
  idempotencyKey: string;
  output: unknown;
  signal?: AbortSignal;
};

export type CompletionMessage = {
  role: "user" | "assistant";
  content: string;
};

/**
 * One-off generation with the agent's models, settings and tools, without a
 * chat. Send `prompt` or `messages` (ending with a user message).
 */
export type CompletionInput = {
  agent: string;
  prompt?: string;
  messages?: CompletionMessage[];
  /** Optional. Shown in analytics and audit logs. */
  endUserId?: string;
  platform?: GobhiPlatformInput;
  capabilities?: GobhiCapabilities;
  systemPrompt?: string;
  includeReasoning?: boolean;
  /** Client tools that run in your process. */
  tools?: Record<string, GobhiClientTool>;
  onToolRequest?: (req: ToolRequest) => Promise<unknown>;
  /** Your own labels, kept on the run (max 20 keys). */
  metadata?: Record<string, string>;
  signal?: AbortSignal;
};

export type CompletionUsage = {
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  cachedInputTokens: number;
  /** Null when Gobhi has no price for the model. */
  costUsd: number | null;
};

export type CompletionResult = {
  text: string;
  runId: string;
  /** Gateway model that answered. */
  model: string | null;
  finishReason: string | null;
  usage: CompletionUsage | null;
};

/** Parts yielded by `CompletionStreamResult.fullStream`. */
export type CompletionStreamPart =
  | Exclude<ChatStreamPart, { type: "chat" } | { type: "finish" }>
  | ({ type: "finish" } & CompletionResult);

/** Return value of `gobhi.completions.create()`. Stream, then `await`. */
export type CompletionStreamResult = PromiseLike<CompletionResult> & {
  readonly textStream: AsyncIterable<string>;
  readonly reasoningStream: AsyncIterable<string>;
  readonly fullStream: AsyncIterable<CompletionStreamPart>;
  readonly text: Promise<string>;
  readonly runId: Promise<string>;
};

/** Decision models Gobhi offers. Other strings are passed through. */
export type GobhiDecisionModel =
  | "google/gemini-decision-2"
  | "google/gemini-decision-1"
  | "openai/gpt-6-luna-decisions"
  | (string & {});

/** Text, or JSON-serializable data, that the decision is about. */
export type DecisionState = string | Record<string, unknown> | unknown[];

type DecisionInputBase = {
  agent: string;
  state: DecisionState;
  question: string;
  /** Decision model family. Default `chatgpt`. */
  provider?: "chatgpt" | "gemini";
  /**
   * A specific decision model, e.g. `google/gemini-decision-1`. Defaults to
   * the provider's newest (`google/gemini-decision-2` for Gemini).
   */
  model?: GobhiDecisionModel;
  endUserId?: string;
  signal?: AbortSignal;
};

export type YesOrNoInput = DecisionInputBase & {
  /** What "yes" means for this question. */
  yesMeans?: string;
  noMeans?: string;
};

export type ChooseInput = DecisionInputBase & {
  /** Option name to short description. 2 to 255 options. */
  options: Record<string, string>;
};

export type ScoreInput = DecisionInputBase & {
  /** Ordered level descriptions, lowest first. 2 to 10 levels. */
  levels: string[];
};

export type YesOrNoAnswer = { probability: number; yes: boolean };
export type ChooseAnswer = {
  choice: string;
  probabilities: Record<string, number>;
};
export type ScoreAnswer = {
  score: number;
  probabilities: Record<string, number>;
};

export type DecisionUsage = {
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
};

export type DecisionResult<TAnswer> = {
  runId: string;
  type: "yes_or_no" | "choose" | "score";
  model: string;
  answer: TAnswer;
  usage: DecisionUsage;
};
