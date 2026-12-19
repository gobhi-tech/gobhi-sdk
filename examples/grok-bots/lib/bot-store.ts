import type { StoredBot } from "@/lib/bots";

/**
 * Bots live in this browser's local storage. The conversation itself is the
 * Gobhi chat, so only the name, persona, model, and chat id are kept here.
 */
const KEY = "gobhi-grok-bots";
const END_USER_KEY = "gobhi-grok-end-user";

export type BotState = { bots: StoredBot[]; activeId: string | null };

const listeners = new Set<() => void>();

export function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** The raw string is a stable snapshot for useSyncExternalStore. */
export function getSnapshot() {
  return window.localStorage.getItem(KEY) ?? "";
}

export function getServerSnapshot() {
  return "";
}

export function parseState(raw: string): BotState {
  if (!raw) return { bots: [], activeId: null };
  try {
    const value = JSON.parse(raw) as Partial<BotState>;
    const bots = Array.isArray(value.bots)
      ? value.bots.filter(
          (bot): bot is StoredBot =>
            !!bot &&
            typeof bot.chatId === "string" &&
            typeof bot.name === "string" &&
            typeof bot.persona === "string" &&
            typeof bot.model === "string",
        )
      : [];
    const activeId =
      typeof value.activeId === "string" &&
      bots.some((bot) => bot.chatId === value.activeId)
        ? value.activeId
        : (bots[0]?.chatId ?? null);
    return { bots, activeId };
  } catch {
    return { bots: [], activeId: null };
  }
}

export function writeState(state: BotState) {
  window.localStorage.setItem(KEY, JSON.stringify(state));
  for (const listener of listeners) listener();
}

/** One stable id per browser, shared by every bot. */
export function endUserId() {
  const existing = window.localStorage.getItem(END_USER_KEY);
  if (existing) return existing;
  const id = crypto.randomUUID();
  window.localStorage.setItem(END_USER_KEY, id);
  return id;
}
