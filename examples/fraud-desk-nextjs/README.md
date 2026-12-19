# Fraud desk (Next.js)

Score a batch of messages for fraud. A fast Gobhi decision tool answers first. Messages where it is below 95% sure go to a second Gobhi run on a chat model for review.

Inspired by the confidence-routing pattern in the fraud detection builds on Made with Jev.

## What it shows

- Two `gobhi.chat()` runs from one route handler: decision tool first, chat model second.
- Routing by confidence in your own code.
- The agent key stays on the server. The browser only calls `/api/run`.

## Run

From this folder:

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000. Set `GOBHI_API_KEY` and `GOBHI_AGENT` in `.env.local` first.

## Gobhi agent setup

Enable this platform tool on the agent:

- `gemini_decision_yes_or_no`

Use `chatgpt_decision_yes_or_no` instead by setting `GOBHI_TOOLS=chatgpt_decision_yes_or_no`. The review pass runs with no decision tools. The Gobhi backend needs `AI_GATEWAY_API_KEY` for live runs.

## Try it

Click **Check 10 messages**. The sample has a fake bank alert, a gift card scam, a changed-bank-details invoice, and a few real messages. Edit the text or paste your own, separated by a line of `---`.

## Public deploy

`RATE_LIMIT_PER_MIN` caps runs per visitor IP (default 12). A run takes at most 20 messages of 4,000 characters each. Keep `.env.local` out of git.
