# Link planner (plain HTML)

List your pages, one per line, as `url | title | what it covers`. Gobhi picks the best internal link for each page and writes the anchor text. Download the plan as a CSV.

Inspired by the SEO and internal-linking builds on Made with Jev.

## What it shows

- A frontend with no build step: `public/index.html`, `public/app.js`, and `public/styles.css`.
- A small Node backend in `server/`. `npm start` serves `public/` and `/api/*`.
- The agent key lives in `.env` and is read only in `server/gobhi.mjs`. The browser only calls `/api/run`.
- One `gemini_decision_choose` call per page, batched in one `gobhi_run_tool_script` step.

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

Click **Plan links** with the sample site. The internal-linking guide and the audit tool tend to attract links from the SEO basics posts. Paste your own pages to get a plan for your site.

## Public deploy

`RATE_LIMIT_PER_MIN` caps runs per visitor IP (default 12). A run takes 2 to 12 pages of 300 characters each. Keep `.env` out of git.
