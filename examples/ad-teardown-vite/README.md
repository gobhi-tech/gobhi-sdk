# Ad teardown (Vite + React)

A seeded swipe file of ten ads. Gobhi labels each ad by hook, offer, call to action, and funnel stage. The page then counts each label and filters the ads when you click one.

Inspired by the ad-library and swipe-file builds on Made with Jev.

## What it shows

- A Vite + React frontend with a small Node backend. `npm run dev` serves `/api/*` through a Vite plugin. `npm start` serves `dist/` and `/api/*` from `server/index.mjs`.
- The agent key lives in `.env` and is read only in `server/gobhi.mjs`. The browser only calls `/api/ads` and `/api/run`.
- The server owns the swipe file, so visitors cannot send their own text through your key.
- One small run per ad (five at a time), each with four parallel `gemini_decision_choose` calls. One large run with 40 calls tends to stop partway.
- Labels are read from the decision tool results (`tool-completed` events in `result.fullStream`), not from the agent's reply. The page shows how many of the 40 labels came from Gobhi, and hovering a label shows the decision model's confidence.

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

Enable the `gemini_decision_choose` platform tool on the agent. To use ChatGPT decisions, enable `chatgpt_decision_choose` and set `GOBHI_TOOLS=chatgpt_decision_choose`. The Gobhi backend needs `AI_GATEWAY_API_KEY` for live runs.

## Try it

Click **Tear down the swipe file**. Then click a label such as `free trial` or `question` to filter the ads.

## Public deploy

`RATE_LIMIT_PER_MIN` caps clicks per visitor IP (default 12). One click starts ten Gobhi runs and creates ten chats for `GOBHI_END_USER_ID`. Keep `.env` out of git.

`tool-completed` events come from the `gobhi-sdk` in this repo (`file:../..`). If you install the published `0.1.0-beta.2` instead, no labels arrive.
