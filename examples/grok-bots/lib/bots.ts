/**
 * Shared by the browser and the route handlers. No secrets in here.
 *
 * The browser keeps each bot's name, persona, and model in local storage and
 * sends them on every turn, so the server validates all of it before it
 * reaches Gobhi.
 */

export const GROK_MODELS = [
  { id: "spacexai/grok-4.7", label: "Grok 4.7" },
  { id: "spacexai/grok-4.6", label: "Grok 4.6" },
  { id: "spacexai/grok-4.3", label: "Grok 4.3" },
  { id: "spacexai/grok-4.20-non-reasoning", label: "Grok 4.20 fast replies" },
] as const;

export const DEFAULT_MODEL: string = GROK_MODELS[0].id;

export const MAX_NAME = 40;
export const MAX_PERSONA = 2000;

export type BotConfig = {
  name: string;
  persona: string;
  model: string;
};

/** A bot as the browser stores it. One bot is one Gobhi chat. */
export type StoredBot = BotConfig & {
  chatId: string;
  createdAt: number;
  /** Avatar id from AVATARS. Browser-only: the server never sees it. */
  avatar?: string;
};

/**
 * Faces from BoopFace (https://github.com/CX-ArtLab/BoopFace, MIT). Each one is
 * a head shape plus a skin and eye color. Skin numbers are permanent in
 * BoopFace, so ids stored in local storage keep working.
 */
export type Avatar = {
  id: string;
  label: string;
  headShape:
    | "original"
    | "bot"
    | "retro-bot"
    | "cat"
    | "ghost"
    | "cloud"
    | "alien"
    | "fire"
    | "water"
    | "pillow"
    | "helmet"
    | "flower";
  skin?: string;
  eyeColor?: string;
  color?: string;
};

export const AVATARS: Avatar[] = [
  {
    id: "spark",
    label: "Spark",
    headShape: "original",
    color: "#08090b",
    eyeColor: "#2bd67b",
  },
  { id: "gummy", label: "Gummy", headShape: "pillow", skin: "301" },
  { id: "jelly", label: "Jelly", headShape: "cloud", skin: "601" },
  { id: "chrome", label: "Chrome", headShape: "retro-bot", skin: "901" },
  { id: "whisker", label: "Whisker", headShape: "cat", skin: "2101" },
  { id: "boo", label: "Boo", headShape: "ghost", skin: "801" },
  { id: "ember", label: "Ember", headShape: "fire", skin: "701" },
  { id: "drop", label: "Drop", headShape: "water", skin: "201" },
  { id: "visitor", label: "Visitor", headShape: "alien", skin: "1601" },
  { id: "bolt", label: "Bolt", headShape: "helmet", skin: "1901" },
  { id: "candy", label: "Candy", headShape: "flower", skin: "1501" },
  { id: "buddy", label: "Buddy", headShape: "bot", skin: "501" },
];

export const DEFAULT_AVATAR = AVATARS[0].id;

export function avatarById(id: string | undefined): Avatar {
  return AVATARS.find((item) => item.id === id) ?? AVATARS[0];
}

export const PRESETS: Array<{ name: string; persona: string; avatar: string }> =
  [
    {
      name: "Grok",
      avatar: "spark",
      persona:
        "You are a witty, direct assistant. Answer plainly, add a little humor when it fits, and say so when you are unsure.",
    },
    {
      name: "Code buddy",
      avatar: "bolt",
      persona:
        "You are a senior engineer pairing with the user. Ask one clarifying question when the task is vague, show small code examples, and explain trade-offs briefly.",
    },
    {
      name: "Research analyst",
      avatar: "chrome",
      persona:
        "You are a careful research analyst. Structure answers with short headings, separate facts from guesses, and end with the key takeaway.",
    },
    {
      name: "Study coach",
      avatar: "buddy",
      persona:
        "You are a patient study coach. Explain ideas step by step, check understanding with a short question, and keep encouragement honest and brief.",
    },
  ];

export class BotInputError extends Error {}

/** Validate a bot sent by the browser. Throws BotInputError with a safe message. */
export function parseBot(raw: unknown): BotConfig {
  if (!raw || typeof raw !== "object") {
    throw new BotInputError("Choose a bot first.");
  }
  const input = raw as Record<string, unknown>;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const persona = typeof input.persona === "string" ? input.persona.trim() : "";
  const model = typeof input.model === "string" ? input.model.trim() : "";

  if (!name) throw new BotInputError("Give the bot a name.");
  if (name.length > MAX_NAME) {
    throw new BotInputError(`Keep the bot name under ${MAX_NAME} characters.`);
  }
  if (!persona) throw new BotInputError("Describe how the bot should behave.");
  if (persona.length > MAX_PERSONA) {
    throw new BotInputError(
      `Keep the persona under ${MAX_PERSONA} characters.`,
    );
  }
  if (!GROK_MODELS.some((item) => item.id === model)) {
    throw new BotInputError("That model is not available for this app.");
  }
  return { name, persona, model };
}

/** The system prompt Gobhi receives for a bot. */
export function systemPromptFor(bot: BotConfig) {
  return [
    `You are ${bot.name}.`,
    bot.persona,
    "Stay in character for this whole conversation. Keep replies concise unless the user asks for depth.",
  ].join("\n\n");
}
