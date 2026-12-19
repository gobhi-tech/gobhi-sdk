# Draft scorer (Vite + React)

Paste a post, email, or ad. Gobhi scores the hook, clarity, specificity, and call to action from 0 to 10 and rewrites the weakest part.

Inspired by the content-scoring builds on Made with Jev.

## What it shows

- A Vite + React frontend with a small Node backend. `npm run dev` serves `/api/*` through a Vite plugin. `npm start` serves `dist/` and `/api/*` from `server/index.mjs`.
- The agent key lives in `.env` and is read only in `server/gobhi.mjs`. The browser only calls `/api/run`.
- One decision tool (`gemini_decision_score`) called four times in parallel.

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

Enable the `gemini_decision_score` platform tool on the agent. To use ChatGPT decisions, enable `chatgpt_decision_score` and set `GOBHI_TOOLS=chatgpt_decision_score`. The Gobhi backend needs `AI_GATEWAY_API_KEY` for live runs.

## Try it

Click **Score my draft**. The sample is a vague announcement, so specificity and the call to action score low. Edit the text and score again.

## Public deploy

`RATE_LIMIT_PER_MIN` caps runs per visitor IP (default 12). Drafts are limited to 3,000 characters. Keep `.env` out of git.
