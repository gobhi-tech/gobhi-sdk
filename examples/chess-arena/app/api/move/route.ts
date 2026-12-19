import type { Chess, Move } from "chess.js";

import {
  colorName,
  findMove,
  GameInputError,
  moveText,
  outcome,
  replay,
} from "@/lib/game";
import { isChessModel, type ChessModelId } from "@/lib/models";
import {
  checkRate,
  cleanChatId,
  cleanEndUserId,
  fail,
  gobhiClient,
} from "@/lib/server";

export const maxDuration = 300;

type MoveRequest = {
  moves?: unknown;
  model?: unknown;
  chatId?: unknown;
  endUserId?: unknown;
};

export type MoveResponse = {
  san: string;
  from: string;
  to: string;
  chatId: string;
  runId: string;
  ms: number;
  attempts: number;
  /** True when the model never gave a legal move and a random one was played. */
  fallback: boolean;
  /** The model's last reply, trimmed. Shown when the move was a fallback. */
  reply: string;
};

const SYSTEM_PROMPT = `You are a strong chess player in a game against an opponent.
Each message gives you the current position, the game so far, and every legal move.
Reply with exactly one move from the legal move list, written the same way (standard algebraic notation, for example Nf3, exd5, O-O, e8=Q).
Do not explain the move. Do not add anything else.`;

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
      throw new GameInputError("Pick one of the listed models.");
    }
    const model: ChessModelId = body.model;
    const game = replay(body.moves);
    const plies = game.history().length;
    if (outcome(game, plies).over) {
      throw new GameInputError("The game is already over.");
    }

    const { gobhi, agent } = gobhiClient();
    const endUserId = cleanEndUserId(body.endUserId);
    const legal = game.moves({ verbose: true });
    const started = Date.now();

    // One Gobhi chat per side per game. The first move creates it.
    let chatId = cleanChatId(body.chatId);
    let runId = "";
    let reply = "";
    let message = positionMessage(game, legal);
    let found: Move | null = null;
    let attempts = 0;

    while (!found && attempts < 2) {
      attempts += 1;
      const result = await gobhi.chat({
        agent,
        endUserId,
        message,
        chatId,
        systemPrompt: SYSTEM_PROMPT,
        platform: { model },
        // No platform tools, and no silent switch to a fallback model: the
        // move must come from the model the player picked.
        capabilities: { platform_tools: [], model_auto_select: false },
        signal: request.signal,
      });
      chatId = result.chatId;
      runId = result.runId;
      reply = result.text;
      found = findMove(reply, legal);
      if (!found) message = retryMessage(reply, legal);
    }

    const fallback = !found;
    const move = found ?? legal[Math.floor(Math.random() * legal.length)];

    const response: MoveResponse = {
      san: move.san,
      from: move.from,
      to: move.to,
      chatId: chatId ?? "",
      runId,
      ms: Date.now() - started,
      attempts,
      fallback,
      reply: reply.trim().slice(0, 300),
    };
    return Response.json(response);
  } catch (error) {
    if (request.signal.aborted) {
      return Response.json({ error: "Cancelled." }, { status: 499 });
    }
    return fail(error);
  }
}
