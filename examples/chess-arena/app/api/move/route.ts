import type { Chess, Move } from "chess.js";

import {
  colorName,
  findMove,
  GameInputError,
  moveText,
  outcome,
  replay,
} from "@/lib/game";
import { isChessModel, isDecisionModel, type ChessModelId } from "@/lib/models";
import {
  checkRate,
  cleanEndUserId,
  describeError,
  fail,
  gobhiClient,
} from "@/lib/server";

export const maxDuration = 300;

type MoveRequest = {
  moves?: unknown;
  model?: unknown;
  endUserId?: unknown;
};

export type MoveUsage = {
  inputTokens: number;
  outputTokens: number;
  /** Null when Gobhi has no price for the model. */
  costUsd: number | null;
};

export type MoveResponse = {
  san: string;
  from: string;
  to: string;
  /** The Gobhi completion or decision run behind the move. */
  runId: string;
  ms: number;
  /** Chat models can need a second ask. Decisions always take one. */
  attempts: number;
  /** True when the model never gave a legal move and a random one was played. */
  fallback: boolean;
  /** The model's last reply, or the decision's pick and confidence. */
  reply: string;
  /** Summed over every attempt. */
  usage: MoveUsage;
};

/** What a model is doing while a move is pending. */
export type MovePhase = "waiting" | "thinking" | "writing" | "tool" | "retry";

/** One line of the route's newline-delimited JSON response. */
export type MoveEvent =
  | { type: "status"; phase: MovePhase; tool?: string }
  | ({ type: "move" } & MoveResponse)
  | { type: "error"; error: string };

type Send = (event: MoveEvent) => void;

type Play = {
  gobhi: ReturnType<typeof gobhiClient>["gobhi"];
  agent: string;
  game: Chess;
  legal: Move[];
  model: ChessModelId;
  endUserId: string;
  signal: AbortSignal;
};

type Played = {
  found: Move | null;
  runId: string;
  reply: string;
  attempts: number;
  usage: MoveUsage;
};

const SYSTEM_PROMPT = `You are a strong chess player in a game against an opponent.
Each message gives you the current position, the game so far, and every legal move.
Reply with exactly one move from the legal move list, written the same way (standard algebraic notation, for example Nf3, exd5, O-O, e8=Q).
Do not explain the move. Do not add anything else.`;

const PIECES = {
  p: "pawn",
  n: "knight",
  b: "bishop",
  r: "rook",
  q: "queen",
  k: "king",
} as const;

function positionMessage(game: Chess, legal: Move[]) {
  const color = colorName(game.turn());
  const moves = moveText(game.history()) || "(no moves yet)";
  return [
    `You play ${color}. It is your move.`,
    `Position (FEN): ${game.fen()}`,
    `Game so far: ${moves}`,
    `Legal moves: ${legal.map((move) => move.san).join(", ")}`,
    `Your move:`,
  ].join("\n");
}

function retryMessage(reply: string, legal: Move[]) {
  const said = reply.trim().slice(0, 40) || "(empty reply)";
  return [
    `"${said}" is not a legal move in this position.`,
    `Reply with exactly one of these moves and nothing else: ${legal
      .map((move) => move.san)
      .join(", ")}`,
  ].join("\n");
}

/** A chat model plays with completions: one stateless call per attempt. */
async function chatMove(input: Play, send: Send): Promise<Played> {
  const { gobhi, agent, game, legal, model } = input;

  const messages: Array<{ role: "user" | "assistant"; content: string }> = [
    { role: "user", content: positionMessage(game, legal) },
  ];
  const usage: MoveUsage = { inputTokens: 0, outputTokens: 0, costUsd: null };
  let runId = "";
  let reply = "";
  let found: Move | null = null;
  let attempts = 0;

  while (!found && attempts < 2) {
    attempts += 1;
    let phase: MovePhase = attempts > 1 ? "retry" : "waiting";
    send({ type: "status", phase });

    const run = gobhi.completions.create({
      agent,
      endUserId: input.endUserId,
      messages,
      systemPrompt: SYSTEM_PROMPT,
      // Stream the model's reasoning so the board can show it is thinking.
      includeReasoning: true,
      platform: { model },
      // No platform tools, and no silent switch to a fallback model: the
      // move must come from the model the player picked.
      capabilities: { platform_tools: [], model_auto_select: false },
      metadata: { app: "chess-arena", player: model },
      signal: input.signal,
    });

    // Report each change of phase once, not every token.
    const mark = (next: MovePhase, tool?: string) => {
      if (next === phase) return;
      phase = next;
      send({ type: "status", phase, ...(tool ? { tool } : {}) });
    };
    for await (const part of run.fullStream) {
      if (part.type === "reasoning-delta") mark("thinking");
      else if (part.type === "text-delta") mark("writing");
      else if (part.type === "tool-started") mark("tool", part.tool);
    }
    const result = await run;
    runId = result.runId;
    reply = result.text;
    if (result.usage) {
      usage.inputTokens += result.usage.inputTokens;
      usage.outputTokens += result.usage.outputTokens;
      if (result.usage.costUsd !== null) {
        usage.costUsd = (usage.costUsd ?? 0) + result.usage.costUsd;
      }
    }
    found = findMove(reply, legal);
    if (!found) {
      // The retry sees its own bad reply, as it would in a chat.
      messages.push(
        { role: "assistant", content: reply.trim() || "(empty reply)" },
        { role: "user", content: retryMessage(reply, legal) },
      );
    }
  }
  return { found, runId, reply, attempts, usage };
}

/**
 * A decision player never writes a move. Gobhi picks one of the legal moves
 * and says how sure it is, so the move is always legal.
 */
async function decisionMove(input: Play, send: Send): Promise<Played> {
  const { gobhi, agent, game, legal } = input;
  const color = colorName(game.turn());
  // A decision is one request with no stream, so there is only one phase.
  send({ type: "status", phase: "waiting" });

  const result = await gobhi.decisions.choose({
    agent,
    model: input.model,
    endUserId: input.endUserId,
    state: {
      fen: game.fen(),
      to_move: color,
      game_so_far: moveText(game.history()) || "(no moves yet)",
    },
    question: `You play ${color}. Pick the strongest move for ${color} in this position.`,
    options: Object.fromEntries(
      legal.map((move) => [
        move.san,
        `${PIECES[move.piece]} ${move.from} to ${move.to}${
          move.captured ? `, captures a ${PIECES[move.captured]}` : ""
        }${move.promotion ? `, promotes to a ${PIECES[move.promotion]}` : ""}`,
      ]),
    ),
    signal: input.signal,
  });

  const { choice, probabilities } = result.answer;
  const chance = probabilities[choice];
  return {
    found: legal.find((move) => move.san === choice) ?? null,
    runId: result.runId,
    reply:
      typeof chance === "number"
        ? `${choice} (${Math.round(chance * 100)}% sure)`
        : choice,
    attempts: 1,
    usage: {
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      costUsd: result.usage.costUsd,
    },
  };
}

export async function POST(request: Request) {
  let body: MoveRequest;
  try {
    body = (await request.json()) as MoveRequest;
  } catch {
    return Response.json(
      { error: "Send a JSON move request." },
      { status: 400 },
    );
  }

  try {
    checkRate(request);
    if (!isChessModel(body.model)) {
      throw new GameInputError("Pick one of the listed players.");
    }
    const model: ChessModelId = body.model;
    const game = replay(body.moves);
    const plies = game.history().length;
    if (outcome(game, plies).over) {
      throw new GameInputError("The game is already over.");
    }

    const legal = game.moves({ verbose: true });
    // Config errors surface here as a normal JSON response, before streaming.
    const { gobhi, agent } = gobhiClient();
    const play = isDecisionModel(model) ? decisionMove : chatMove;
    const input: Play = {
      gobhi,
      agent,
      game,
      legal,
      model,
      endUserId: cleanEndUserId(body.endUserId),
      signal: request.signal,
    };

    // Newline-delimited JSON: status lines while the model works, then the move.
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send: Send = (event) => {
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
          } catch {
            // The browser closed the stream (cancelled move). Nothing to tell.
          }
        };
        const started = Date.now();
        try {
          const { found, runId, reply, attempts, usage } = await play(
            input,
            send,
          );
          const move = found ?? legal[Math.floor(Math.random() * legal.length)];
          send({
            type: "move",
            san: move.san,
            from: move.from,
            to: move.to,
            runId,
            ms: Date.now() - started,
            attempts,
            fallback: !found,
            reply: reply.trim().slice(0, 300),
            usage,
          });
        } catch (error) {
          if (!request.signal.aborted) {
            send({ type: "error", error: describeError(error).message });
          }
        } finally {
          try {
            controller.close();
          } catch {
            // Already closed by a cancel.
          }
        }
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (request.signal.aborted) {
      return Response.json({ error: "Cancelled." }, { status: 499 });
    }
    return fail(error);
  }
}
