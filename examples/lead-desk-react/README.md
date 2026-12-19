# Lead desk (React)

Describe your ideal customer, paste leads one per line, and Gobhi gives each lead a fit score from 0 to 10 and a route: send to sales, nurture, or discard.

Inspired by the lead-qualification builds on Made with Jev.

## What it shows

- A React frontend bundled with esbuild and a small Node backend. `npm run dev` rebuilds the bundle on change and serves it with the API. `npm start` serves `public/` and `/api/*` from `server/index.mjs`.
- The agent key lives in `.env` and is read only in `server/gobhi.mjs`. The browser only calls `/api/run`.
- `gemini_decision_score` and `gemini_decision_choose` for every lead, batched in one `gobhi_run_tool_script` step.

## Run

From this folder:

```bash
cp .env.example .env
npm install
npm run dev
```

Open http://localhost:3000. Set `GOBHI_API_KEY` and `GOBHI_AGENT` in `.env` first. For production, run `npm run build` and then `npm start`.

## Gobhi agent setup

Enable these platform tools on the agent:

- `gemini_decision_choose`
- `gemini_decision_score`

The Gobhi backend needs `AI_GATEWAY_API_KEY` for live runs.

## Try it

Click **Qualify 10 leads**. The sample mixes real operations leaders with an intern, a student, and a recruiter. Edit the ideal customer to see the routes change.

## Public deploy

`RATE_LIMIT_PER_MIN` caps runs per visitor IP (default 12). A run takes at most 20 leads of 300 characters each. Keep `.env` out of git.
