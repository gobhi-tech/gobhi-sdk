# Listing finder (React)

Search sixteen rental listings in plain language. Gobhi checks every listing against your whole request and gives a reason for each yes or no.

Inspired by the natural-language property search builds on Made with Jev.

## What it shows

- A React frontend bundled with esbuild and a small Node backend. `npm run dev` rebuilds the bundle on change and serves it with the API. `npm start` serves `public/` and `/api/*` from `server/index.mjs`.
- The agent key lives in `.env` and is read only in `server/gobhi.mjs`. The browser only calls `/api/listings` and `/api/run`.
- The server owns the listings, so visitors send only a short search phrase.
- 16 `gemini_decision_yes_or_no` calls batched in one `gobhi_run_tool_script` step.

## Run

From this folder:

```bash
cp .env.example .env
npm install
npm run dev
```

Open http://localhost:3000. Set `GOBHI_API_KEY` and `GOBHI_AGENT` in `.env` first. For production, run `npm run build` and then `npm start`.

## Gobhi agent setup

Enable the `gemini_decision_yes_or_no` platform tool on the agent. To use ChatGPT decisions, enable `chatgpt_decision_yes_or_no` and set `GOBHI_TOOLS=chatgpt_decision_yes_or_no`. The Gobhi backend needs `AI_GATEWAY_API_KEY` for live runs.

## Try it

Click **Find matches** with the sample search. Try "a studio under $1,300 that allows cats" or "garage and a yard".

## Public deploy

`RATE_LIMIT_PER_MIN` caps runs per visitor IP (default 12). Searches are limited to 300 characters. Keep `.env` out of git.
