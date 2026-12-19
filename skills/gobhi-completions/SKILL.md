---
name: gobhi-completions
description: Run one-off Gobhi completions and yes/no, choose, or score decisions with gobhi-sdk. Use when a client needs a single generation without a chat, structured classification, routing, scoring, or probability answers from a Gobhi agent.
---

# Gobhi completions and decisions

Use these when the app needs one answer, not a conversation. Neither creates a chat. Each call is recorded as a run and shows up in the agent's analytics as a single message.

| Need                                        | Use                             |
| ------------------------------------------- | ------------------------------- |
| Free text from the agent's models and tools | `gobhi.completions.create()`    |
| A yes/no probability                        | `gobhi.decisions.yesOrNo()`     |
| Pick one of several options                 | `gobhi.decisions.choose()`      |
| Rate on ordered levels                      | `gobhi.decisions.score()`       |
| A conversation the user continues           | `gobhi.chat()` (see gobhi-chat) |

## Completions

```ts
const { text, usage, runId } = await gobhi.completions.create({
  agent: process.env.GOBHI_AGENT!,
  prompt: "Summarize this ticket in one line: …",
});
```

- Send `prompt` or `messages`, never both. `messages` must end with a `user` message.
- It streams like `chat()`: read `textStream`, `reasoningStream`, or `fullStream`, then `await` the result.
- The result is `{ text, runId, model, finishReason, usage }`. `usage.costUsd` is null when Gobhi has no price for the model.
- `platform`, `capabilities`, `systemPrompt`, and `includeReasoning` work as in `chat()`, and can only narrow the agent's saved config.
- Client `tools` with `execute` or `onToolRequest` work as in `chat()`.
- Image, audio, and video generation need a chat and are skipped. Sandbox tools get a scratch drive for the run only.
- `metadata` (up to 20 string keys) is kept on the run for your own labels.

## Decisions

```ts
const { answer } = await gobhi.decisions.yesOrNo({
  agent: process.env.GOBHI_AGENT!,
  state: { order: 4412, delivered: false },
  question: "Should we refund this order?",
});
if (answer.yes) await refund(4412); // answer.probability is 0–1

const route = await gobhi.decisions.choose({
  agent: process.env.GOBHI_AGENT!,
  state: ticketText,
  question: "Which team should handle this?",
  options: { billing: "Payments and invoices", tech: "Bugs and outages" },
});
// route.answer.choice is one of the option names

const urgency = await gobhi.decisions.score({
  agent: process.env.GOBHI_AGENT!,
  state: ticketText,
  question: "How urgent is this?",
  levels: ["Can wait", "This week", "Today", "Right now"],
});
```

- `state` is text or JSON. Keep it to what the question needs.
- `choose` takes 2 to 255 options (name to description). `score` takes 2 to 10 levels, lowest first.
- `provider` is `"chatgpt"` (default) or `"gemini"`. Pass `model` for a specific decision model: `google/gemini-decision-2` (Gemini default), `google/gemini-decision-1`, or `openai/gpt-6-luna-decisions`.
- Every result is `{ runId, type, model, answer, usage }`.
- Threshold on `probability` or `probabilities` for risky actions instead of trusting `yes` alone.

## Rules

1. Call these from a server. Never put the `gb_agent_…` key in browser code.
2. Pass a stable `endUserId` when the call is on behalf of a user, so analytics can attribute it.
3. Catch `GobhiError`. A failed completion or decision has `code` `run_failed` or `status` 502.
