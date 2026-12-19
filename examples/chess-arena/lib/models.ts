/**
 * Players you can pick. The move route accepts only these ids, so the
 * browser cannot spend credits on anything else.
 *
 * `chat` players are Gobhi-hosted chat models, asked for a move with a
 * completion. `decision` players use the decisions API: Gobhi picks one of
 * the legal moves, so they can never play an illegal move.
 */
export const CHESS_MODELS = [
  { id: "spacexai/grok-4.7", label: "Grok 4.7", family: "Grok", kind: "chat" },
  { id: "spacexai/grok-4.3", label: "Grok 4.3", family: "Grok", kind: "chat" },
  {
    id: "spacexai/grok-4.20-non-reasoning",
    label: "Grok 4.20 Fast",
    family: "Grok",
    kind: "chat",
  },
  {
    id: "openai/gpt-6.3-astra",
    label: "GPT-6.3 Astra",
    family: "GPT",
    kind: "chat",
  },
  {
    id: "openai/gpt-6.2-sol",
    label: "GPT-6.2 Sol",
    family: "GPT",
    kind: "chat",
  },
  { id: "openai/gpt-6-luna", label: "GPT-6 Luna", family: "GPT", kind: "chat" },
  {
    id: "anthropic/claude-sonnet-5.5",
    label: "Claude Sonnet 5.5",
    family: "Claude",
    kind: "chat",
  },
  {
    id: "anthropic/claude-haiku-5.5",
    label: "Claude Haiku 5.5",
    family: "Claude",
    kind: "chat",
  },
  {
    id: "google/gemini-4-neon",
    label: "Gemini 4 Neon",
    family: "Gemini",
    kind: "chat",
  },
  {
    id: "google/gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    family: "Gemini",
    kind: "chat",
  },
  {
    id: "decision/chatgpt",
    label: "ChatGPT Decision",
    family: "Decision API",
    kind: "decision",
    provider: "chatgpt",
  },
  {
    id: "decision/gemini",
    label: "Gemini Decision",
    family: "Decision API",
    kind: "decision",
    provider: "gemini",
  },
] as const;

export type ChessModel = (typeof CHESS_MODELS)[number];
export type ChessModelId = ChessModel["id"];

export const MODEL_FAMILIES = [
  "Grok",
  "GPT",
  "Claude",
  "Gemini",
  "Decision API",
] as const;

export function isChessModel(value: unknown): value is ChessModelId {
  return CHESS_MODELS.some((model) => model.id === value);
}

export function modelLabel(id: string) {
  return CHESS_MODELS.find((model) => model.id === id)?.label ?? id;
}

/** `"chatgpt"` or `"gemini"` for decision players, null for chat models. */
export function decisionProvider(id: ChessModelId) {
  const model = CHESS_MODELS.find((item) => item.id === id);
  return model && model.kind === "decision" ? model.provider : null;
}
