"use client";

import * as React from "react";
import type { Chess, Color, PieceSymbol, Square } from "chess.js";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"] as const;

/** Column of each piece in /pieces/chess-pieces.svg (white row, then black). */
const SPRITE_COLUMN: Record<PieceSymbol, number> = {
  k: 0,
  q: 1,
  b: 2,
  n: 3,
  r: 4,
  p: 5,
};

const PIECE_NAME: Record<PieceSymbol, string> = {
  k: "king",
  q: "queen",
  b: "bishop",
  n: "knight",
  r: "rook",
  p: "pawn",
};

export function Piece({
  type,
  color,
  className = "",
}: {
  type: PieceSymbol;
  color: Color;
  className?: string;
}) {
  return (
    <span
      role="img"
      aria-label={`${color === "w" ? "White" : "Black"} ${PIECE_NAME[type]}`}
      className={`block bg-no-repeat ${className}`}
      style={{
        backgroundImage: "url(/pieces/chess-pieces.svg)",
        backgroundSize: "600% 200%",
        backgroundPosition: `${SPRITE_COLUMN[type] * 20}% ${color === "w" ? 0 : 100}%`,
      }}
    />
  );
}

export type BoardProps = {
  game: Chess;
  /** Which side sits at the bottom. */
  orientation: Color;
  /** Side the person may move, or null when no one may move right now. */
  movable: Color | null;
  lastMove: { from: string; to: string } | null;
  onMove: (from: Square, to: Square, promotion?: PieceSymbol) => void;
};

export function Board({
  game,
  orientation,
  movable,
  lastMove,
  onMove,
}: BoardProps) {
  const [selected, setSelected] = React.useState<Square | null>(null);
  const [promotion, setPromotion] = React.useState<{
    from: Square;
    to: Square;
  } | null>(null);

  const fen = game.fen();
  const [prevFen, setPrevFen] = React.useState(fen);
  if (fen !== prevFen) {
    setPrevFen(fen);
    setSelected(null);
    setPromotion(null);
  }

  const files = orientation === "w" ? FILES : [...FILES].reverse();
  const ranks = orientation === "w" ? RANKS : [...RANKS].reverse();

  const targets = React.useMemo(() => {
    if (!selected) return new Map<string, boolean>();
    const moves = game.moves({ square: selected, verbose: true });
    return new Map(moves.map((move) => [move.to, Boolean(move.captured)]));
  }, [game, selected]);

  const checkSquare = React.useMemo(() => {
    if (!game.inCheck()) return null;
    const turn = game.turn();
    for (const row of game.board()) {
      for (const cell of row) {
        if (cell && cell.type === "k" && cell.color === turn) return cell.square;
      }
    }
    return null;
  }, [game]);

  function canPick(square: Square) {
    const piece = game.get(square);
    return Boolean(movable && piece && piece.color === movable && game.turn() === movable);
  }

  function tryMove(from: Square, to: Square) {
    const options = game.moves({ square: from, verbose: true });
    const matches = options.filter((move) => move.to === to);
    if (matches.length === 0) return false;
    if (matches.some((move) => move.promotion)) {
      setPromotion({ from, to });
      return true;
    }
    onMove(from, to);
    return true;
  }

  function clickSquare(square: Square) {
    if (promotion) return;
    if (selected && selected !== square && tryMove(selected, square)) return;
    setSelected(canPick(square) && selected !== square ? square : null);
  }

  return (
    <div className="select-none">
      <div className="grid grid-cols-[1.75rem_1fr] grid-rows-[1fr_1.75rem]">
        <div className="grid grid-rows-8">
          {ranks.map((rank) => (
            <span
              key={rank}
              className="flex items-center justify-center text-sm font-semibold text-[#c9ccd6]"
            >
              {rank}
            </span>
          ))}
        </div>

        <div className="relative aspect-square w-[min(88vw,calc(100dvh-9rem),40rem)]">
          <div className="grid size-full grid-cols-8 grid-rows-8 overflow-hidden">
            {ranks.map((rank, row) =>
              files.map((file, col) => {
                const square = `${file}${rank}` as Square;
                const piece = game.get(square);
                const light = (row + col) % 2 === 0;
                const isLast =
                  lastMove?.from === square || lastMove?.to === square;
                const target = targets.get(square);
                return (
                  <button
                    key={square}
                    type="button"
                    aria-label={square}
                    onClick={() => clickSquare(square)}
                    onDragOver={(event) => {
                      if (selected) event.preventDefault();
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      if (selected) tryMove(selected, square);
                    }}
                    className={`relative flex items-center justify-center outline-none ${
                      isLast
                        ? light
                          ? "bg-[#f4e4a1]"
                          : "bg-[#d8c77a]"
                        : light
                          ? "bg-[#ebe5d6]"
                          : "bg-[#8299b6]"
                    }`}
                  >
                    {selected === square ? (
                      <span className="absolute inset-0 bg-[#5b7fd6]/45" />
                    ) : null}
                    {checkSquare === square ? (
                      <span className="absolute inset-0 bg-[radial-gradient(circle,rgba(239,68,68,0.9)_0%,rgba(239,68,68,0.35)_55%,transparent_75%)]" />
                    ) : null}
                    {piece ? (
                      <span
                        draggable={canPick(square)}
                        onDragStart={(event) => {
                          event.dataTransfer.effectAllowed = "move";
                          setSelected(square);
                        }}
                        className={`relative size-[88%] ${
                          canPick(square)
                            ? "cursor-grab active:cursor-grabbing"
                            : ""
                        }`}
                      >
                        <Piece
                          type={piece.type}
                          color={piece.color}
                          className="size-full"
                        />
                      </span>
                    ) : null}
                    {target !== undefined ? (
                      target ? (
                        <span className="pointer-events-none absolute inset-[6%] rounded-full border-[0.35rem] border-[#1e2230]/35" />
                      ) : (
                        <span className="pointer-events-none absolute size-[28%] rounded-full bg-[#1e2230]/30" />
                      )
                    ) : null}
                  </button>
                );
              }),
            )}
          </div>

          {promotion ? (
            <div className="absolute inset-0 flex items-center justify-center bg-[#1e2230]/60">
              <div className="flex gap-2 rounded-xl bg-[#2a2f3d] p-3 shadow-2xl ring-1 ring-white/10">
                {(["q", "r", "b", "n"] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    aria-label={`Promote to ${PIECE_NAME[type]}`}
                    className="size-16 rounded-lg bg-[#ebe5d6] p-1 hover:bg-[#f6f1e4]"
                    onClick={() => {
                      const choice = promotion;
                      setPromotion(null);
                      onMove(choice.from, choice.to, type);
                    }}
                  >
                    <Piece type={type} color={game.turn()} className="size-full" />
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <span />
        <div className="grid grid-cols-8">
          {files.map((file) => (
            <span
              key={file}
              className="flex items-center justify-center text-sm font-semibold text-[#c9ccd6]"
            >
              {file}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
