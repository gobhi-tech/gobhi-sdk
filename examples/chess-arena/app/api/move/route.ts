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
import { checkRate, cleanEndUserId, fail, gobhiClient } from "@/lib/server";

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

type Play = {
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
async function chatMove(input: Play): Promise<Played> {
  const { gobhi, agent } = gobhiClient();
  const { game, legal, model } = input;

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
    const result = await gobhi.completions.create({
      agent,
      endUserId: input.endUserId,
      messages,
      systemPrompt: SYSTEM_PROMPT,
      platform: { model },
      // No platform tools, and no silent switch to a fallback model: the
      // move must come from the model the player picked.
      capabilities: { platform_tools: [], model_auto_select: false },
      metadata: { app: "chess-arena", player: model },
      signal: input.signal,
    });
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
async function decisionMove(input: Play): Promise<Played> {
  const { gobhi, agent } = gobhiClient();
  const { game, legal } = input;
  const color = colorName(game.turn());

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
    return Response.json({ error: "Send a JSON move request." }, { status: 400 });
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
    const started = Date.now();
    const play = isDecisionModel(model) ? decisionMove : chatMove;
    const { found, runId, reply, attempts, usage } = await play({
      game,
      legal,
      model,
      endUserId: cleanEndUserId(body.endUserId),
      signal: request.signal,
    });

    const move = found ?? legal[Math.floor(Math.random() * legal.length)];
    const response: MoveResponse = {
      san: move.san,
      from: move.from,
      to: move.to,
      runId,
      ms: Date.now() - started,
      attempts,
      fallback: !found,
      reply: reply.trim().slice(0, 300),
      usage,
    };
    return Response.json(response);
  } catch (error) {
    if (request.signal.aborted) {
      return Response.json({ error: "Cancelled." }, { status: 499 });
    }
    return fail(error);
  }
}
