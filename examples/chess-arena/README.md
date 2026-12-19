# Chess Arena

Play chess against a model, or watch two models play each other. Pick Grok, GPT, Claude, or Gemini chat models, or a Decision API player (GPT-6 Luna Decisions, Gemini Decision 2, or Gemini Decision 1), for each AI side. Built with Next.js, [chess.js](https://github.com/jhlywa/chess.js), and `gobhi-sdk`.

## How it works

- **Chat models move with a completion.** `app/api/move` calls `gobhi.completions.create()` with a chess system prompt and the model picked for that side. There is no chat: each move is one stateless run, so later moves cost no more than early ones.
- **The board shows what the model is doing.** The move route streams newline-delimited JSON: status lines while the model works, then the move. For chat models the route reads `fullStream` from the completion (with `includeReasoning`) and reports Waiting for model, Thinking (reasoning is streaming), Writing move, a tool call if one runs, or Retrying. Decision players make a single request with no stream, so they only show Waiting for decision. Not every model exposes its reasoning, and those go straight from waiting to writing.
- **Decision players choose from the legal moves.** For a Decision API player the route calls `gobhi.decisions.choose()` with the position as `state` and every legal move as an option. The answer is always one of the options, so these players never need a retry or a random move. The reply shows how sure the model was.
- **The server rebuilds the game.** The browser sends the moves played so far, never a position. The route replays them with chess.js, so an illegal or edited game is rejected before any model is called.
- **Every prompt holds the whole position.** The FEN, the PGN, and the list of legal moves go into each message, so the model never has to remember the board.
- **Illegal chat replies get one retry.** The route looks for a legal move in the reply (SAN like `Nf3` or coordinates like `g1f3`). If there is none, it sends a second completion with the bad reply and the legal list. If that also fails, it plays a random legal move, and the move list marks it `random`.
- **Every move shows up in analytics.** Each completion or decision is a run on the agent, listed in the dashboard with a Completion or Decision badge.
- **The picked model is the one that plays.** The route sends `capabilities: { platform_tools: [], model_auto_select: false }`, so the agent's own tools stay off and Gobhi does not switch to a fallback model.
- **The server checks the model.** Only ids in `lib/models.ts` are accepted, and the route rate limits per IP (60 moves a minute by default).

The agent key is read only in the route handler and never reaches the browser.

## Run

```bash
cp .env.example .env.local
npm install
npm run dev
```

Fill in `GOBHI_API_KEY` and `GOBHI_AGENT`. Point `GOBHI_BASE_URL` at a local Gobhi backend or `https://www.gobhi.tech`.

## Playing

- **Human vs AI:** pick your colour and the opponent's model, then press New game. Click or drag a piece to move it. Take back undoes your last move and the reply.
- **AI vs AI:** pick a model for White and for Black, then press Start match. Pause, resume, and the pause between moves are in the side panel. If a move request fails, the match pauses and Retry asks again.
- Copy PGN copies the game so you can open it in any chess app.

## Decision API vs chat models

Put a Decision API player against a chat model in AI vs AI. The stats panel compares the two sides for the current game: average time per move, how often the first answer was a legal move, random moves, tokens, and cost. Decision players are fast and always legal, but they answer in one shot with no reasoning, so they may play weaker chess than a reasoning chat model.

The Decision API players use the agent's project credits like any other run. They need `gobhi-sdk` `0.1.0-beta.5` or newer for the `model` option.

## Add a model

Add it to `CHESS_MODELS` in `lib/models.ts` with `kind: "chat"` for a chat model or `kind: "decision"` for a decision model. The dropdowns and the server check both read that list.

## Cost

Each chat half-move is one completion, or two when the first reply is not a legal move. Each decision half-move is one decision run. The move list and the stats panel show the time and cost of each move.

## Credits

The chess pieces in `public/pieces/chess-pieces.svg` are [Chess_Pieces_Sprite.svg](https://commons.wikimedia.org/wiki/File:Chess_Pieces_Sprite.svg) by jurgenwesterhof, adapted from work by Cburnett, used unchanged under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
