"use client";

import * as React from "react";
import { Chess, type Color, type PieceSymbol, type Square } from "chess.js";

import type {
  MoveEvent,
  MovePhase,
  MoveResponse,
  MoveUsage,
} from "@/app/api/move/route";
import { Board, Piece } from "@/components/board";
import { colorName, outcome } from "@/lib/game";
import {
  CHESS_MODELS,
  isDecisionModel,
  MODEL_FAMILIES,
  modelLabel,
  type ChessModelId,
} from "@/lib/models";

type Mode = "human-ai" | "ai-ai";

type Setup = {
  mode: Mode;
  /** Only used in human-ai. */
  humanColor: Color;
  models: Record<Color, ChessModelId>;
};

type MoveRecord = {
  san: string;
  from: string;
  to: string;
  color: Color;
  /** "human", or the model that played it. */
  by: "human" | ChessModelId;
  ms?: number;
  attempts?: number;
  fallback?: boolean;
  reply?: string;
  usage?: MoveUsage;
};

/** A move being asked for, and what the model is doing right now. */
type Pending = {
  color: Color;
  model: ChessModelId;
  since: number;
  phase: MovePhase;
  /** Set while phase is "tool". */
  tool?: string;
};

type Live = {
  setup: Setup;
  records: MoveRecord[];
};

const DEFAULT_SETUP: Setup = {
  mode: "human-ai",
  humanColor: "w",
  models: { w: "openai/gpt-6.2-sol", b: "spacexai/grok-4.7" },
};

const DELAYS = [
  { ms: 300, label: "Fast" },
  { ms: 1200, label: "Normal" },
  { ms: 3000, label: "Slow" },
];

const END_USER_KEY = "gobhi-chess-end-user";

function endUserId() {
  const existing = window.localStorage.getItem(END_USER_KEY);
  if (existing) return existing;
  const id = crypto.randomUUID();
  window.localStorage.setItem(END_USER_KEY, id);
  return id;
}

function gameFrom(records: MoveRecord[]) {
  const game = new Chess();
  for (const record of records) game.move(record.san);
  return game;
}

function isAi(setup: Setup, color: Color) {
  return setup.mode === "ai-ai" || setup.humanColor !== color;
}

async function errorFrom(response: Response) {
  try {
    const body = (await response.json()) as { error?: unknown };
    if (typeof body.error === "string") return body.error;
  } catch {
    // not JSON
  }
  return `Request failed (${response.status}).`;
}

/** What to show while a move is pending. Decision players have one phase. */
function phaseLabel(pending: Pending) {
  if (isDecisionModel(pending.model)) return "Waiting for decision";
  switch (pending.phase) {
    case "thinking":
      return "Thinking";
    case "writing":
      return "Writing move";
    case "tool":
      return pending.tool ? `Calling ${pending.tool}` : "Calling a tool";
    case "retry":
      return "Retrying, last reply was not legal";
    default:
      return "Waiting for model";
  }
}

/** Read the move route's newline-delimited JSON. Resolves with the move. */
async function readMoveStream(
  response: Response,
  onStatus: (event: Extract<MoveEvent, { type: "status" }>) => void,
): Promise<MoveResponse> {
  if (!response.body) throw new Error("The move response had no body.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let move: MoveResponse | null = null;

  const handle = (line: string) => {
    if (!line.trim()) return;
    const event = JSON.parse(line) as MoveEvent;
    if (event.type === "status") onStatus(event);
    else if (event.type === "error") throw new Error(event.error);
    else move = event;
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) handle(line);
  }
  handle(buffer);
  if (!move) throw new Error("The move stream ended without a move.");
  return move;
}

/** Wall-clock time for the move timer. Only called from event handlers. */
function timestamp() {
  return Date.now();
}

/** PGN with the players' names, for pasting into a chess app. */
function pgnFor(records: MoveRecord[], setup: Setup) {
  const game = gameFrom(records);
  const name = (color: Color) =>
    isAi(setup, color) ? modelLabel(setup.models[color]) : "You";
  game.setHeader("Event", "Chess Arena");
  game.setHeader("White", name("w"));
  game.setHeader("Black", name("b"));
  game.setHeader(
    "Date",
    new Date().toISOString().slice(0, 10).replace(/-/g, "."),
  );
  return game.pgn();
}

function formatMs(ms: number) {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

function formatCost(usd: number) {
  if (usd === 0) return "$0";
  return usd < 0.01 ? `$${usd.toFixed(5)}` : `$${usd.toFixed(3)}`;
}

type SideStats = {
  moves: number;
  avgMs: number;
  /** Share of moves that were legal on the first ask. */
  firstTry: number;
  random: number;
  tokens: number;
  /** Null when no move had a known price. */
  cost: number | null;
};

/** Per-side numbers for comparing chat models with decision players. */
function sideStats(records: MoveRecord[], color: Color): SideStats | null {
  const mine = records.filter(
    (record) => record.color === color && record.by !== "human",
  );
  if (mine.length === 0) return null;
  let ms = 0;
  let firstTry = 0;
  let random = 0;
  let tokens = 0;
  let cost: number | null = null;
  for (const record of mine) {
    ms += record.ms ?? 0;
    if (!record.fallback && (record.attempts ?? 1) === 1) firstTry += 1;
    if (record.fallback) random += 1;
    if (record.usage) {
      tokens += record.usage.inputTokens + record.usage.outputTokens;
      if (record.usage.costUsd !== null) {
        cost = (cost ?? 0) + record.usage.costUsd;
      }
    }
  }
  return {
    moves: mine.length,
    avgMs: Math.round(ms / mine.length),
    firstTry: firstTry / mine.length,
    random,
    tokens,
    cost,
  };
}

const VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};
const START_COUNT: Record<PieceSymbol, number> = {
  p: 8,
  n: 2,
  b: 2,
  r: 2,
  q: 1,
  k: 1,
};

/** Pieces each side has taken, and the material lead. */
function captures(game: Chess) {
  const left: Record<Color, Record<PieceSymbol, number>> = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
  };
  for (const row of game.board()) {
    for (const cell of row) if (cell) left[cell.color][cell.type] += 1;
  }
  const taken = (victim: Color) =>
    (["q", "r", "b", "n", "p"] as const).flatMap((type) =>
      Array.from(
        { length: Math.max(0, START_COUNT[type] - left[victim][type]) },
        () => type,
      ),
    );
  const material = (color: Color) =>
    (Object.keys(VALUES) as PieceSymbol[]).reduce(
      (sum, type) => sum + VALUES[type] * left[color][type],
      0,
    );
  return {
    /** Pieces that white has captured (black pieces), and the reverse. */
    w: taken("b"),
    b: taken("w"),
    lead: material("w") - material("b"),
  };
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = React.useState(since);
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, []);
  return <>{((now - since) / 1000).toFixed(1)}s</>;
}

function ModelSelect({
  value,
  onChange,
  label,
}: {
  value: ChessModelId;
  onChange: (value: ChessModelId) => void;
  label: string;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-xs font-medium text-[#9aa1b4]">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as ChessModelId)}
        className="h-10 rounded-lg border border-white/10 bg-[#161a24] px-3 text-sm font-normal text-[#e7e9ef] outline-none focus:border-[#8299b6]"
      >
        {MODEL_FAMILIES.map((family) => (
          <optgroup key={family} label={family}>
            {CHESS_MODELS.filter((model) => model.family === family).map(
              (model) => (
                <option key={model.id} value={model.id}>
                  {model.label}
                </option>
              ),
            )}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: React.ReactNode }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-[#161a24] p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={`flex h-8 items-center justify-center gap-1.5 rounded-md text-sm transition-colors ${
            value === option.value
              ? "bg-[#8299b6] font-medium text-[#10131b]"
              : "text-[#9aa1b4] hover:text-[#e7e9ef]"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function PlayerCard({
  color,
  setup,
  pending,
  taken,
  lead,
  winner,
}: {
  color: Color;
  setup: Setup;
  pending: Pending | null;
  taken: PieceSymbol[];
  lead: number;
  winner: Color | null | undefined;
}) {
  const ai = isAi(setup, color);
  const name = ai ? modelLabel(setup.models[color]) : "You";
  const active = pending?.color === color;
  const advantage = color === "w" ? lead : -lead;
  return (
    <div className="flex h-12 items-center gap-3 px-7">
      <span
        className={`flex size-9 shrink-0 items-center justify-center rounded-md ${
          color === "w" ? "bg-[#ebe5d6]" : "bg-[#3a4152]"
        } ${active ? "ring-2 ring-[#f3d77a]" : ""}`}
      >
        <Piece type="k" color={color} className="size-7" />
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="flex items-center gap-2 text-sm font-semibold text-[#e7e9ef]">
          <span className="truncate">{name}</span>
          {ai ? (
            <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-[#9aa1b4]">
              AI
            </span>
          ) : null}
          {winner === color ? (
            <span className="rounded bg-[#f3d77a] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#10131b]">
              Winner
            </span>
          ) : null}
        </span>
        <span className="flex h-4 items-center gap-0.5 text-xs text-[#9aa1b4]">
          {active ? (
            <span className="flex items-center gap-1.5 text-[#f3d77a]">
              <span className="size-1.5 animate-pulse rounded-full bg-[#f3d77a]" />
              {phaseLabel(pending)} <Elapsed since={pending.since} />
            </span>
          ) : (
            <>
              {taken.map((type, index) => (
                <Piece
                  key={`${type}-${index}`}
                  type={type}
                  color={color === "w" ? "b" : "w"}
                  className="-mr-1 size-4"
                />
              ))}
              {advantage > 0 ? (
                <span className="ml-2 font-medium">+{advantage}</span>
              ) : null}
            </>
          )}
        </span>
      </div>
    </div>
  );
}

export function Arena() {
  const [live, setLive] = React.useState<Live>({
    setup: DEFAULT_SETUP,
    records: [],
  });
  const [draft, setDraft] = React.useState<Setup>(DEFAULT_SETUP);
  const [pending, setPending] = React.useState<Pending | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [paused, setPaused] = React.useState(false);
  const [delay, setDelay] = React.useState(DELAYS[1].ms);
  const [flipped, setFlipped] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  // Async work reads these, so a stale closure never moves for an old game.
  const liveRef = React.useRef(live);
  const pausedRef = React.useRef(paused);
  const delayRef = React.useRef(delay);
  const gameIdRef = React.useRef(0);
  const timerRef = React.useRef<number | undefined>(undefined);
  const abortRef = React.useRef<AbortController | null>(null);
  const listRef = React.useRef<HTMLOListElement>(null);

  const game = React.useMemo(() => gameFrom(live.records), [live.records]);
  const result = outcome(game, live.records.length);
  const lastRecord = live.records.at(-1);
  const { setup } = live;

  function commit(next: Live) {
    liveRef.current = next;
    setLive(next);
    requestAnimationFrame(() => {
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
    });
  }

  function cancelPending() {
    window.clearTimeout(timerRef.current);
    abortRef.current?.abort();
    abortRef.current = null;
    setPending(null);
  }

  /** If it is an AI's turn, ask the server for its move. */
  function advance() {
    const current = liveRef.current;
    const position = gameFrom(current.records);
    if (outcome(position, current.records.length).over) return;
    const color = position.turn();
    if (!isAi(current.setup, color) || pausedRef.current) return;

    const id = gameIdRef.current;
    const wait =
      current.setup.mode === "ai-ai" && current.records.length > 0
        ? delayRef.current
        : 250;
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      void requestMove(id, color);
    }, wait);
  }

  async function requestMove(id: number, color: Color) {
    const current = liveRef.current;
    const model = current.setup.models[color];
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setPending({ color, model, since: timestamp(), phase: "waiting" });

    try {
      const response = await fetch("/api/move", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          moves: current.records.map((record) => record.san),
          model,
          endUserId: endUserId(),
        }),
      });
      if (!response.ok) throw new Error(await errorFrom(response));
      const move = await readMoveStream(response, (event) => {
        if (id !== gameIdRef.current) return;
        setPending((now) =>
          now && now.color === color
            ? { ...now, phase: event.phase, tool: event.tool }
            : now,
        );
      });
      if (id !== gameIdRef.current) return;

      const latest = liveRef.current;
      commit({
        ...latest,
        records: [
          ...latest.records,
          {
            san: move.san,
            from: move.from,
            to: move.to,
            color,
            by: model,
            ms: move.ms,
            attempts: move.attempts,
            fallback: move.fallback,
            reply: move.reply,
            usage: move.usage,
          },
        ],
      });
      setPending(null);
      advance();
    } catch (err) {
      if (controller.signal.aborted || id !== gameIdRef.current) return;
      setPending(null);
      setError(err instanceof Error ? err.message : "The move request failed.");
      pausedRef.current = true;
      setPaused(true);
    }
  }

  function newGame(next: Setup) {
    cancelPending();
    gameIdRef.current += 1;
    pausedRef.current = false;
    setPaused(false);
    setError(null);
    setFlipped(false);
    commit({ setup: next, records: [] });
    advance();
  }

  function humanMove(from: Square, to: Square, promotion?: PieceSymbol) {
    const current = liveRef.current;
    const position = gameFrom(current.records);
    let san: string;
    try {
      san = position.move({ from, to, promotion }).san;
    } catch {
      return;
    }
    commit({
      ...current,
      records: [
        ...current.records,
        {
          san,
          from,
          to,
          color: position.turn() === "w" ? "b" : "w",
          by: "human",
        },
      ],
    });
    advance();
  }

  function togglePause() {
    const next = !paused;
    pausedRef.current = next;
    setPaused(next);
    if (next) {
      cancelPending();
    } else {
      setError(null);
      advance();
    }
  }

  function undo() {
    // Take back to the person's last move, so it is their turn again.
    cancelPending();
    gameIdRef.current += 1;
    const current = liveRef.current;
    const records = [...current.records];
    while (records.length > 0) {
      const removed = records.pop();
      if (removed?.by === "human") break;
    }
    pausedRef.current = false;
    setPaused(false);
    setError(null);
    commit({ ...current, records });
  }

  React.useEffect(
    () => () => {
      window.clearTimeout(timerRef.current);
      abortRef.current?.abort();
    },
    [],
  );

  const baseOrientation: Color =
    setup.mode === "human-ai" ? setup.humanColor : "w";
  const orientation: Color = flipped
    ? baseOrientation === "w"
      ? "b"
      : "w"
    : baseOrientation;
  const top: Color = orientation === "w" ? "b" : "w";
  const movable =
    !result.over &&
    setup.mode === "human-ai" &&
    game.turn() === setup.humanColor &&
    !pending
      ? setup.humanColor
      : null;
  const taken = captures(game);
  const draftChanged = JSON.stringify(draft) !== JSON.stringify(setup);
  const hasHumanMove = live.records.some((record) => record.by === "human");

  let status: React.ReactNode;
  if (result.over) {
    status = result.winner
      ? `${result.reason}. ${colorName(result.winner)} wins.`
      : `Draw by ${result.reason?.toLowerCase()}.`;
  } else if (pending) {
    status = `${modelLabel(pending.model)} (${colorName(pending.color)}): ${phaseLabel(pending).toLowerCase()}…`;
  } else if (paused) {
    status = "Paused.";
  } else if (movable) {
    status = game.inCheck() ? "You are in check. Your move." : "Your move.";
  } else {
    status = `${colorName(game.turn())} to move.`;
  }

  const pairs: Array<[MoveRecord, MoveRecord | undefined]> = [];
  for (let index = 0; index < live.records.length; index += 2) {
    pairs.push([live.records[index], live.records[index + 1]]);
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-[#1e2230] px-4 py-8 text-[#e7e9ef] lg:flex-row lg:items-start">
      <section className="flex flex-col">
        <PlayerCard
          color={top}
          setup={setup}
          pending={pending}
          taken={taken[top]}
          lead={taken.lead}
          winner={result.over ? result.winner : undefined}
        />
        <Board
          game={game}
          orientation={orientation}
          movable={movable}
          lastMove={
            lastRecord ? { from: lastRecord.from, to: lastRecord.to } : null
          }
          onMove={humanMove}
        />
        <PlayerCard
          color={orientation}
          setup={setup}
          pending={pending}
          taken={taken[orientation]}
          lead={taken.lead}
          winner={result.over ? result.winner : undefined}
        />
      </section>

      <aside className="flex w-full max-w-sm flex-col gap-4 lg:mt-12">
        <div className="flex flex-col gap-1">
          <h1 className="text-lg font-semibold">Chess Arena</h1>
          <p className="text-sm text-[#9aa1b4]">
            Play a model, or watch two models play each other. Chat models move
            with a Gobhi completion. Decision API players pick from the legal
            moves, so they never play an illegal one.
          </p>
        </div>

        <div className="flex flex-col gap-3 rounded-xl bg-[#262b39] p-4 ring-1 ring-white/5">
          <Segmented<Mode>
            value={draft.mode}
            onChange={(mode) => setDraft({ ...draft, mode })}
            options={[
              { value: "human-ai", label: "Human vs AI" },
              { value: "ai-ai", label: "AI vs AI" },
            ]}
          />

          {draft.mode === "human-ai" ? (
            <>
              <div className="flex flex-col gap-1.5 text-xs font-medium text-[#9aa1b4]">
                You play
                <Segmented<Color>
                  value={draft.humanColor}
                  onChange={(humanColor) => setDraft({ ...draft, humanColor })}
                  options={[
                    {
                      value: "w",
                      label: (
                        <>
                          <Piece type="k" color="w" className="size-5" /> White
                        </>
                      ),
                    },
                    {
                      value: "b",
                      label: (
                        <>
                          <Piece type="k" color="b" className="size-5" /> Black
                        </>
                      ),
                    },
                  ]}
                />
              </div>
              <ModelSelect
                label="Opponent model"
                value={draft.models[draft.humanColor === "w" ? "b" : "w"]}
                onChange={(model) =>
                  setDraft({
                    ...draft,
                    models: {
                      ...draft.models,
                      [draft.humanColor === "w" ? "b" : "w"]: model,
                    },
                  })
                }
              />
            </>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <ModelSelect
                label="White"
                value={draft.models.w}
                onChange={(w) =>
                  setDraft({ ...draft, models: { ...draft.models, w } })
                }
              />
              <ModelSelect
                label="Black"
                value={draft.models.b}
                onChange={(b) =>
                  setDraft({ ...draft, models: { ...draft.models, b } })
                }
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => newGame(draft)}
            className={`h-10 rounded-lg text-sm font-semibold transition-colors ${
              draftChanged || result.over || live.records.length === 0
                ? "bg-[#ebe5d6] text-[#10131b] hover:bg-white"
                : "bg-white/5 text-[#e7e9ef] hover:bg-white/10"
            }`}
          >
            {draft.mode === "ai-ai" ? "Start match" : "New game"}
          </button>
        </div>

        <div className="flex flex-col gap-3 rounded-xl bg-[#262b39] p-4 ring-1 ring-white/5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium" aria-live="polite">
              {status}
            </p>
            {pending ? (
              <span className="text-xs tabular-nums text-[#f3d77a]">
                <Elapsed since={pending.since} />
              </span>
            ) : null}
          </div>

          {error ? (
            <div className="rounded-lg bg-[#3b2230] p-3 text-sm text-[#ffb4c0] ring-1 ring-[#ff6b81]/30">
              {error}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {!result.over && (setup.mode === "ai-ai" || error) ? (
              <button
                type="button"
                onClick={togglePause}
                className="h-8 rounded-md bg-white/5 px-3 text-sm hover:bg-white/10"
              >
                {paused ? (error ? "Retry" : "Resume") : "Pause"}
              </button>
            ) : null}
            {setup.mode === "human-ai" && hasHumanMove ? (
              <button
                type="button"
                onClick={undo}
                className="h-8 rounded-md bg-white/5 px-3 text-sm hover:bg-white/10"
              >
                Take back
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setFlipped(!flipped)}
              className="h-8 rounded-md bg-white/5 px-3 text-sm hover:bg-white/10"
            >
              Flip board
            </button>
            <button
              type="button"
              disabled={live.records.length === 0}
              onClick={() => {
                void navigator.clipboard
                  .writeText(pgnFor(live.records, setup))
                  .then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1500);
                  });
              }}
              className="h-8 rounded-md bg-white/5 px-3 text-sm hover:bg-white/10 disabled:opacity-40"
            >
              {copied ? "Copied" : "Copy PGN"}
            </button>
          </div>

          {setup.mode === "ai-ai" ? (
            <div className="flex flex-col gap-1.5 text-xs font-medium text-[#9aa1b4]">
              Pause between moves
              <Segmented<string>
                value={String(delay)}
                onChange={(value) => {
                  delayRef.current = Number(value);
                  setDelay(Number(value));
                }}
                options={DELAYS.map((item) => ({
                  value: String(item.ms),
                  label: item.label,
                }))}
              />
            </div>
          ) : null}
        </div>

        <StatsPanel records={live.records} setup={setup} />

        <div className="flex min-h-0 flex-col rounded-xl bg-[#262b39] ring-1 ring-white/5">
          <div className="flex items-center justify-between px-4 pt-3 pb-2 text-xs font-medium text-[#9aa1b4]">
            <span>Moves</span>
            <span>{live.records.length} half-moves</span>
          </div>
          <ol
            ref={listRef}
            className="max-h-72 overflow-y-auto px-2 pb-2 text-sm lg:max-h-[calc(100dvh-34rem)]"
          >
            {pairs.length === 0 ? (
              <li className="px-2 py-3 text-[#9aa1b4]">No moves yet.</li>
            ) : null}
            {pairs.map(([white, black], index) => (
              <li
                key={index}
                className="grid grid-cols-[2rem_1fr_1fr] items-start gap-1 rounded-md px-2 py-1 odd:bg-white/[0.03]"
              >
                <span className="pt-0.5 text-[#6f7689] tabular-nums">
                  {index + 1}.
                </span>
                <MoveCell record={white} />
                {black ? <MoveCell record={black} /> : <span />}
              </li>
            ))}
          </ol>
        </div>

        <p className="text-xs text-[#6f7689]">
          Pieces by Cburnett and jurgenwesterhof,{" "}
          <a
            className="underline hover:text-[#9aa1b4]"
            href="https://commons.wikimedia.org/wiki/File:Chess_Pieces_Sprite.svg"
            target="_blank"
            rel="noreferrer"
          >
            CC BY-SA 3.0
          </a>
          .
        </p>
      </aside>
    </main>
  );
}

function MoveCell({ record }: { record: MoveRecord }) {
  return (
    <span className="flex flex-col">
      <span className="flex items-center gap-1.5">
        <span className="font-semibold">{record.san}</span>
        {record.fallback ? (
          <span
            title={`No legal move in the reply, so a random move was played. Reply: ${record.reply || "(empty)"}`}
            className="rounded bg-[#f3d77a]/15 px-1 text-[10px] font-medium text-[#f3d77a]"
          >
            random
          </span>
        ) : record.attempts && record.attempts > 1 ? (
          <span
            title="The first reply was not a legal move, so the model was asked again."
            className="rounded bg-white/5 px-1 text-[10px] text-[#9aa1b4]"
          >
            retry
          </span>
        ) : null}
      </span>
      {record.by !== "human" ? (
        <span
          className="text-[11px] text-[#6f7689]"
          title={record.reply ? `Reply: ${record.reply}` : undefined}
        >
          {modelLabel(record.by)}
          {record.ms !== undefined ? ` · ${formatMs(record.ms)}` : ""}
          {record.usage?.costUsd != null
            ? ` · ${formatCost(record.usage.costUsd)}`
            : ""}
        </span>
      ) : null}
    </span>
  );
}

/** Side-by-side numbers, so a chat model and a decision player can be compared. */
function StatsPanel({
  records,
  setup,
}: {
  records: MoveRecord[];
  setup: Setup;
}) {
  const sides = (["w", "b"] as const)
    .filter((color) => isAi(setup, color))
    .map((color) => ({ color, stats: sideStats(records, color) }));
  if (!sides.some((side) => side.stats)) return null;

  const rows: Array<{ label: string; value: (stats: SideStats) => string }> = [
    { label: "Moves", value: (stats) => String(stats.moves) },
    { label: "Avg time", value: (stats) => formatMs(stats.avgMs) },
    {
      label: "Legal first try",
      value: (stats) => `${Math.round(stats.firstTry * 100)}%`,
    },
    { label: "Random moves", value: (stats) => String(stats.random) },
    { label: "Tokens", value: (stats) => stats.tokens.toLocaleString() },
    {
      label: "Cost",
      value: (stats) => (stats.cost === null ? "n/a" : formatCost(stats.cost)),
    },
  ];

  return (
    <div className="rounded-xl bg-[#262b39] p-4 text-xs ring-1 ring-white/5">
      <table className="w-full tabular-nums">
        <thead>
          <tr className="text-[#9aa1b4]">
            <th className="pb-2 text-left font-medium">This game</th>
            {sides.map(({ color }) => (
              <th key={color} className="pb-2 text-right font-medium">
                <span className="block text-[#e7e9ef]">
                  {modelLabel(setup.models[color])}
                </span>
                <span className="font-normal">
                  {colorName(color)}
                  {isDecisionModel(setup.models[color])
                    ? " · Decision API"
                    : ""}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-t border-white/5">
              <td className="py-1 text-[#9aa1b4]">{row.label}</td>
              {sides.map(({ color, stats }) => (
                <td key={color} className="py-1 text-right">
                  {stats ? row.value(stats) : "–"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
