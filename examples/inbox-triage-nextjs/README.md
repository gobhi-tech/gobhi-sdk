# Inbox triage (Next.js)

Paste a batch of emails and Gobhi decides the bucket, urgency, and priority for each one. The page shows which Gobhi decision tools ran.

Inspired by the "500 emails for 3.5 cents" style of build on Made with Jev, running on a Gobhi agent.

## What it shows

- A Next.js route handler calls `gobhi.chat()` with decision tools.
- The agent key stays on the server. The browser only calls `/api/run`.
- `lib/gobhi.ts` is the whole integration. `app/api/run/route.ts` holds the prompt.

## Run

From this folder:

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000. Set `GOBHI_API_KEY` and `GOBHI_AGENT` in `.env.local` first.

## Gobhi agent setup

In the Gobhi dashboard, enable these platform tools on the agent:

- `gemini_decision_choose`
- `gemini_decision_yes_or_no`
- `gemini_decision_score`

To use ChatGPT decisions, enable the `chatgpt_decision_*` tools and set `GOBHI_TOOLS` in `.env.local`. The Gobhi backend needs `AI_GATEWAY_API_KEY` for live runs.

## Try it

Click **Triage 12 emails**. The sample inbox has a deal deadline, a receipt, a newsletter, a scam, and an outage report. Edit the text or paste your own emails, separated by a line of `---`. A run takes at most 20 emails.

## Public deploy

`RATE_LIMIT_PER_MIN` caps runs per visitor IP (default 12). Inputs are limited to 20 items of 4,000 characters each. Keep `.env.local` out of git.
