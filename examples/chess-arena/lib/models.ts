/**
 * Models a player can pick. The move route accepts only these ids, so the
 * browser cannot spend credits on anything else.
 */
export const CHESS_MODELS = [
  { id: "spacexai/grok-4.7", label: "Grok 4.7", family: "Grok" },
  { id: "spacexai/grok-4.3", label: "Grok 4.3", family: "Grok" },
  {
    id: "spacexai/grok-4.20-non-reasoning",
    label: "Grok 4.20 Fast",
    family: "Grok",
  },
  { id: "openai/gpt-6.3-astra", label: "GPT-6.3 Astra", family: "GPT" },
  { id: "openai/gpt-6.2-sol", label: "GPT-6.2 Sol", family: "GPT" },
  { id: "openai/gpt-6-luna", label: "GPT-6 Luna", family: "GPT" },
  {
    id: "anthropic/claude-sonnet-5.5",
    label: "Claude Sonnet 5.5",
    family: "Claude",
  },
  {
    id: "anthropic/claude-haiku-5.5",
    label: "Claude Haiku 5.5",
    family: "Claude",
  },
  { id: "google/gemini-4-neon", label: "Gemini 4 Neon", family: "Gemini" },
  {
    id: "google/gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    family: "Gemini",
  },
] as const;

export type ChessModel = (typeof CHESS_MODELS)[number];
export type ChessModelId = ChessModel["id"];

export const MODEL_FAMILIES = ["Grok", "GPT", "Claude", "Gemini"] as const;

export function isChessModel(value: unknown): value is ChessModelId {
  return CHESS_MODELS.some((model) => model.id === value);
}

export function modelLabel(id: string) {
  return CHESS_MODELS.find((model) => model.id === id)?.label ?? id;
}
