"use client";

import * as React from "react";
import type { UIMessage } from "ai";
import { Loader2Icon, PlusIcon, Trash2Icon } from "lucide-react";

import { BotFace, MOODS, type Mood } from "@/components/bot-face";
import { Thread } from "@/components/thread";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  endUserId,
  getServerSnapshot,
  getSnapshot,
  parseState,
  subscribe,
  writeState,
} from "@/lib/bot-store";
import {
  AVATARS,
  DEFAULT_AVATAR,
  DEFAULT_MODEL,
  GROK_MODELS,
  MAX_NAME,
  MAX_PERSONA,
  PRESETS,
  type StoredBot,
} from "@/lib/bots";

type GobhiMessage = UIMessage<{ chatId?: string; runId?: string }>;

async function errorFrom(response: Response) {
  try {
    const body = (await response.json()) as { error?: unknown };
    if (typeof body.error === "string") return body.error;
  } catch {
    // not JSON
  }
  return `Request failed (${response.status}).`;
}

function noopSubscribe() {
  return () => undefined;
}

function modelLabel(id: string) {
  return GROK_MODELS.find((item) => item.id === id)?.label ?? id;
}

function NewBotForm({
  firstBot,
  onCreated,
  onCancel,
}: {
  firstBot: boolean;
  onCreated: (bot: StoredBot) => void;
  onCancel: () => void;
}) {
  const [name, setName] = React.useState(PRESETS[0].name);
  const [persona, setPersona] = React.useState(PRESETS[0].persona);
  const [model, setModel] = React.useState<string>(DEFAULT_MODEL);
  const [avatar, setAvatar] = React.useState<string>(
    PRESETS[0].avatar ?? DEFAULT_AVATAR,
  );
  const [previewMood, setPreviewMood] = React.useState<Mood>("idle");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const bot = { name: name.trim(), persona: persona.trim(), model };
      const response = await fetch("/api/bots", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ bot, endUserId: endUserId() }),
      });
      if (!response.ok) throw new Error(await errorFrom(response));
      const { chatId } = (await response.json()) as { chatId: string };
      onCreated({ ...bot, chatId, avatar, createdAt: Date.now() });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create the bot.",
      );
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 overflow-y-auto px-4 py-8"
    >
      <div className="flex flex-col gap-1">
        <h1 className="text-lg font-medium">
          {firstBot ? "Make your first Grok bot" : "New Grok bot"}
        </h1>
        <p className="text-sm text-muted-foreground">
          Each bot is its own conversation. It keeps the whole history and its
          own personality.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {PRESETS.map((preset) => (
          <Button
            key={preset.name}
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setName(preset.name);
              setPersona(preset.persona);
              setAvatar(preset.avatar);
            }}
          >
            {preset.name}
          </Button>
        ))}
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1.5 text-sm">Face</legend>
        <div className="flex items-center gap-4 rounded-xl border p-3">
          <BotFace
            avatar={avatar}
            mood={previewMood}
            size={104}
            view="3d"
            className="shrink-0"
          />
          <div className="flex min-w-0 flex-col gap-2">
            <span className="text-xs text-muted-foreground">
              Preview how it looks in each state. Try touching it too.
            </span>
            <div className="flex flex-wrap gap-1">
              {MOODS.map((mood) => (
                <Button
                  key={mood}
                  type="button"
                  size="xs"
                  variant={previewMood === mood ? "secondary" : "ghost"}
                  onClick={() => {
                    // Replay the same mood when it is clicked twice.
                    setPreviewMood("idle");
                    window.setTimeout(() => setPreviewMood(mood), 30);
                  }}
                >
                  {mood}
                </Button>
              ))}
            </div>
          </div>
        </div>
        <div
          role="radiogroup"
          aria-label="Choose a face"
          className="grid grid-cols-4 gap-2 sm:grid-cols-6"
        >
          {AVATARS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={avatar === item.id}
              aria-label={item.label}
              title={item.label}
              onClick={() => setAvatar(item.id)}
              className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-xs transition-colors hover:bg-muted ${
                avatar === item.id
                  ? "border-foreground/40 bg-muted"
                  : "border-transparent"
              }`}
            >
              <BotFace
                avatar={item.id}
                size={48}
                interactive={false}
                className="pointer-events-none"
              />
              {item.label}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="flex flex-col gap-1.5 text-sm">
        Name
        <Input
          value={name}
          maxLength={MAX_NAME}
          onChange={(event) => setName(event.target.value)}
          required
        />
      </label>

      <label className="flex flex-col gap-1.5 text-sm">
        How should it behave?
        <Textarea
          value={persona}
          maxLength={MAX_PERSONA}
          onChange={(event) => setPersona(event.target.value)}
          className="min-h-32"
          required
        />
        <span className="text-xs text-muted-foreground">
          {persona.length}/{MAX_PERSONA}
        </span>
      </label>

      <label className="flex flex-col gap-1.5 text-sm">
        Model
        <select
          value={model}
          onChange={(event) => setModel(event.target.value)}
          className="h-9 rounded-lg border bg-transparent px-2.5 text-sm"
        >
          {GROK_MODELS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Could not create the bot</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex gap-2">
        <Button
          type="submit"
          disabled={busy || !name.trim() || !persona.trim()}
        >
          {busy ? <Loader2Icon className="animate-spin" /> : null}
          Create bot
        </Button>
        {!firstBot ? (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

type History =
  | { status: "loading" }
  | { status: "ready"; messages: GobhiMessage[] }
  | { status: "error"; message: string };

/** Loads a bot's saved conversation, then mounts the thread. */
function BotView({ bot }: { bot: StoredBot }) {
  const [history, setHistory] = React.useState<History>({ status: "loading" });

  React.useEffect(() => {
    let cancelled = false;
    const url = `/api/bots/${encodeURIComponent(bot.chatId)}/messages?endUserId=${encodeURIComponent(endUserId())}`;
    void fetch(url)
      .then(async (response) => {
        if (!response.ok) throw new Error(await errorFrom(response));
        return (await response.json()) as {
          messages: Array<{ id: string; role: string; text: string }>;
        };
      })
      .then(({ messages }) => {
        if (cancelled) return;
        setHistory({
          status: "ready",
          messages: messages
            .filter((item) => item.role === "user" || item.role === "assistant")
            .map((item) => ({
              id: item.id,
              role: item.role as "user" | "assistant",
              parts: [{ type: "text" as const, text: item.text }],
            })),
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setHistory({
          status: "error",
          message: err instanceof Error ? err.message : "Could not load chat.",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [bot.chatId]);

  if (history.status === "loading") {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
        <Loader2Icon className="mr-2 size-4 animate-spin" />
        Loading {bot.name}...
      </div>
    );
  }
  if (history.status === "error") {
    return (
      <div className="mx-auto w-full max-w-xl p-6">
        <Alert variant="destructive">
          <AlertTitle>Could not load this bot</AlertTitle>
          <AlertDescription>{history.message}</AlertDescription>
        </Alert>
      </div>
    );
  }
  return <Thread bot={bot} initialMessages={history.messages} />;
}

export function BotsApp() {
  const raw = React.useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
  const hydrated = React.useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const state = React.useMemo(() => parseState(raw), [raw]);
  const [creating, setCreating] = React.useState(false);
  const active =
    state.bots.find((bot) => bot.chatId === state.activeId) ?? state.bots[0];
  const showForm = creating || !active;

  function select(chatId: string) {
    writeState({ ...state, activeId: chatId });
    setCreating(false);
  }

  function created(bot: StoredBot) {
    writeState({ bots: [...state.bots, bot], activeId: bot.chatId });
    setCreating(false);
  }

  function remove(bot: StoredBot) {
    if (!window.confirm(`Delete ${bot.name} and its conversation?`)) return;
    const bots = state.bots.filter((item) => item.chatId !== bot.chatId);
    writeState({
      bots,
      activeId:
        state.activeId === bot.chatId
          ? (bots[0]?.chatId ?? null)
          : state.activeId,
    });
    // Archive the Gobhi chat. If it fails the bot is still gone from this list.
    void fetch("/api/bots", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chatId: bot.chatId, endUserId: endUserId() }),
    }).catch(() => undefined);
  }

  // Local storage is only readable in the browser, so show nothing until
  // hydration finishes instead of flashing the "first bot" form.
  if (!hydrated) return <div className="h-dvh" />;

  return (
    <div className="flex h-dvh flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col gap-2 border-b p-3 md:w-64 md:border-r md:border-b-0">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Grok bots</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setCreating(true)}
            disabled={creating}
          >
            <PlusIcon />
            New bot
          </Button>
        </div>
        <ul className="flex gap-1.5 overflow-x-auto md:flex-col md:overflow-y-auto">
          {state.bots.map((bot) => {
            const isActive = !showForm && bot.chatId === active?.chatId;
            return (
              <li key={bot.chatId} className="group relative shrink-0">
                <button
                  type="button"
                  onClick={() => select(bot.chatId)}
                  className={`flex w-full min-w-36 items-center gap-2.5 rounded-lg border px-3 py-2 pr-9 text-left text-sm transition-colors hover:bg-muted ${
                    isActive
                      ? "border-foreground/30 bg-muted"
                      : "border-transparent"
                  }`}
                >
                  <BotFace
                    avatar={bot.avatar}
                    size={32}
                    interactive={false}
                    className="pointer-events-none shrink-0"
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{bot.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {modelLabel(bot.model)}
                    </span>
                  </span>
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Delete ${bot.name}`}
                  className="absolute top-2 right-2 opacity-60 hover:opacity-100"
                  onClick={() => remove(bot)}
                >
                  <Trash2Icon />
                </Button>
              </li>
            );
          })}
        </ul>
      </aside>

      <section className="flex min-h-0 flex-1 flex-col">
        {showForm ? (
          <NewBotForm
            key={state.bots.length}
            firstBot={state.bots.length === 0}
            onCreated={created}
            onCancel={() => setCreating(false)}
          />
        ) : active ? (
          <BotView key={active.chatId} bot={active} />
        ) : null}
      </section>
    </div>
  );
}
