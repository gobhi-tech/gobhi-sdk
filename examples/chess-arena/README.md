# Chess Arena

Play chess against a model, or watch two models play each other. Pick Grok, GPT, Claude, or Gemini for each AI side. Built with Next.js, [chess.js](https://github.com/jhlywa/chess.js), and `gobhi-sdk`.

## How it works

- **Each AI move is one Gobhi agent run.** `app/api/move` calls `gobhi.chat()` with a chess system prompt and the model picked for that side, then returns the move.
- **The server rebuilds the game.** The browser sends the moves played so far, never a position. The route replays them with chess.js, so an illegal or edited game is rejected before any model is called.
- **Every prompt holds the whole position.** The FEN, the PGN, and the list of legal moves go into each message, so the model never has to remember the board.
- **Illegal replies get one retry.** The route looks for a legal move in the reply (SAN like `Nf3` or coordinates like `g1f3`). If there is none, it asks once more with the legal list. If that also fails, it plays a random legal move, and the move list marks it `random`.
- **One chat per side per game.** The first move of each side creates a Gobhi chat and later moves reuse it, so a game makes two chats, not one per move.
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

## Add a model

Add it to `CHESS_MODELS` in `lib/models.ts`. The dropdowns and the server check both read that list.

## Cost

Each half-move is at least one run. Because a side reuses its chat, later runs also read up to the last 40 messages of that chat, so long games cost more per move. Reasoning models are stronger but slower; the move list shows how long each move took.

## Credits

The chess pieces in `public/pieces/chess-pieces.svg` are [Chess_Pieces_Sprite.svg](https://commons.wikimedia.org/wiki/File:Chess_Pieces_Sprite.svg) by jurgenwesterhof, adapted from work by Cburnett, used unchanged under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
