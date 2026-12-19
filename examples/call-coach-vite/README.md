# Call coach (Vite + React)

Play a canned sales call line by line. After every prospect turn, Gobhi reads the call so far and returns the stage, the strongest objection, the odds of closing, and one line the rep could say next.

Inspired by the live sales-coach builds on Made with Jev. This version coaches a text transcript.

## What it shows

- A Vite + React frontend with a small Node backend. `npm run dev` serves `/api/*` through a Vite plugin. `npm start` serves `dist/` and `/api/*` from `server/index.mjs`.
- The agent key lives in `.env` and is read only in `server/gobhi.mjs`. The browser only calls `/api/call` and `/api/run`.
- The server owns the transcript, so visitors cannot send their own text through your key.
- Decision tools (`choose` for stage and objection, `score` for the close odds) in parallel on every turn.

## Run

From this folder:

```bash
cp .env.example .env
npm install
npm run dev
```

Open the URL Vite prints. Set `GOBHI_API_KEY` and `GOBHI_AGENT` in `.env` first.

For production:

```bash
npm run build
npm start
```

## Gobhi agent setup

Enable these platform tools on the agent:

- `gemini_decision_choose`
- `gemini_decision_score`

The Gobhi backend needs `AI_GATEWAY_API_KEY` for live runs.

## Try it

Click **Play the call**. Five prospect turns trigger five coaching runs. Watch the stage move from discovery to close and the close probability climb once the prospect agrees to a demo.

## Public deploy

`RATE_LIMIT_PER_MIN` caps runs per visitor IP (default 12). One full play uses five runs. Keep `.env` out of git.
