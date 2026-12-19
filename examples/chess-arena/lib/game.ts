import { Chess, type Move } from "chess.js";

/** Longest game the move route accepts, in half-moves. */
export const MAX_PLIES = 600;

export class GameInputError extends Error {}

/**
 * Rebuild a game from its SAN moves. The server never trusts a FEN from the
 * browser: every move is replayed, so an invalid game is rejected here.
 */
export function replay(moves: unknown): Chess {
  if (!Array.isArray(moves)) throw new GameInputError("Send the moves list.");
  if (moves.length > MAX_PLIES) {
    throw new GameInputError(`Games are capped at ${MAX_PLIES} half-moves.`);
  }
  const game = new Chess();
  for (const [index, san] of moves.entries()) {
    if (typeof san !== "string" || san.length > 10) {
      throw new GameInputError(`Move ${index + 1} is not a move.`);
    }
    try {
      game.move(san);
    } catch {
      throw new GameInputError(`Move ${index + 1} (${san}) is not legal.`);
    }
  }
  return game;
}

export type Outcome = {
  over: boolean;
  /** "w", "b", or null for a draw or a game still in progress. */
  winner: "w" | "b" | null;
  reason: string | null;
};

export function outcome(game: Chess, plies: number): Outcome {
  const loser = game.turn();
  if (game.isCheckmate()) {
    return {
      over: true,
      winner: loser === "w" ? "b" : "w",
      reason: "Checkmate",
    };
  }
  if (game.isStalemate()) return draw("Stalemate");
  if (game.isInsufficientMaterial()) return draw("Insufficient material");
  if (game.isThreefoldRepetition()) return draw("Threefold repetition");
  if (game.isDrawByFiftyMoves()) return draw("Fifty-move rule");
  if (plies >= MAX_PLIES) return draw("Move limit reached");
  return { over: false, winner: null, reason: null };
}

function draw(reason: string): Outcome {
  return { over: true, winner: null, reason };
}

function normalize(text: string) {
  return text
    .replace(/[+#!?]/g, "")
    .replace(/0-0-0/g, "O-O-O")
    .replace(/0-0/g, "O-O")
    .trim();
}

/**
 * Find the model's move in its reply. Accepts SAN ("Nf3", "exd5", "O-O") and
 * coordinate notation ("g1f3", "e7e8q"). The first legal one wins.
 */
export function findMove(reply: string, legal: Move[]): Move | null {
  const bySan = new Map<string, Move>();
  const byLan = new Map<string, Move>();
  for (const move of legal) {
    bySan.set(normalize(move.san), move);
    byLan.set(move.lan.toLowerCase(), move);
  }

  const whole = normalize(reply.replace(/[`*_"'.]/g, ""));
  const direct = bySan.get(whole) ?? byLan.get(whole.toLowerCase());
  if (direct) return direct;

  const tokens = reply
    .replace(/[`*_"'()[\]{},;:]/g, " ")
    .split(/\s+/)
    .map((token) => normalize(token.replace(/^\d+\.+/, "").replace(/\.$/, "")))
    .filter(Boolean);
  for (const token of tokens) {
    const move = bySan.get(token) ?? byLan.get(token.toLowerCase());
    if (move) return move;
  }
  return null;
}

/** Numbered move text without PGN headers: "1. e4 e5 2. Nf3". */
export function moveText(sans: string[]) {
  const parts: string[] = [];
  sans.forEach((san, index) => {
    parts.push(index % 2 === 0 ? `${index / 2 + 1}. ${san}` : san);
  });
  return parts.join(" ");
}

export function colorName(color: "w" | "b") {
  return color === "w" ? "White" : "Black";
}
