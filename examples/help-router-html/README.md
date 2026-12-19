# Help router (plain HTML)

Ask a support question. Gobhi picks the matching help article, or "none", and your server returns that article word for word. The model chooses the article and never writes the policy.

Inspired by the support-routing builds on Made with Jev.

## What it shows

- A frontend with no build step: `public/index.html`, `public/app.js`, and `public/styles.css`.
- A small Node backend in `server/`. `npm start` serves `public/` and `/api/*`.
- The agent key lives in `.env` and is read only in `server/gobhi.mjs`. The browser only calls `/api/articles` and `/api/run`.
- One `gemini_decision_choose` call per question. The answer text comes from `server/articles.mjs`, so a wrong model reply can only pick the wrong article and cannot invent a refund rule.

## Run

From this folder:

```bash
cp .env.example .env
npm install
npm start
```

Open http://localhost:3000. Set `GOBHI_API_KEY` and `GOBHI_AGENT` in `.env` first. `npm run dev` restarts the server when server files change.

## Gobhi agent setup

Enable the `gemini_decision_choose` platform tool on the agent. To use ChatGPT decisions, enable `chatgpt_decision_choose` and set `GOBHI_TOOLS=chatgpt_decision_choose`. The Gobhi backend needs `AI_GATEWAY_API_KEY` for live runs.

## Try it

Click one of the suggested questions. "Do you have a mobile app for Android?" matches no article, so the page sends the visitor to a human.

## Public deploy

`RATE_LIMIT_PER_MIN` caps runs per visitor IP (default 12). Questions are limited to 300 characters. Keep `.env` out of git.
