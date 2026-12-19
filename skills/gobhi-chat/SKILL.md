---
name: gobhi-chat
description: Send Gobhi agent messages and stream replies with gobhi-sdk. Use when implementing Gobhi chat, SSE streaming, follow-up turns, durable runs, or platform model and tool selection in a client.
---

# Gobhi chat

Use `gobhi.chat()`. It returns immediately with streams. `await` it for `{ text, chatId, runId }`.

## Send and stream

```ts
import { createGobhi } from "gobhi-sdk";

const gobhi = createGobhi({ apiKey: process.env.GOBHI_API_KEY! });

const result = gobhi.chat({
  agent: process.env.GOBHI_AGENT!,
  endUserId: "user_42",
  message: "What's in my cart?",
  chatId, // omit on the first turn
  platform: {
    models: ["openai_gpt-4o-mini"],
    tools: ["sandbox_bash"],
  },
});

for await (const delta of result.textStream) {
  process.stdout.write(delta);
}

const done = await result;
// persist done.chatId for the next turn
```

`textStream` is assistant text only. Use `fullStream` when the UI must show tool activity:

- `chat` / `run` — ids as soon as they exist
- `text-delta` — token text
- `tool-started` / `tool-completed` — platform or client tools
- `finish` — final text and ids

## Follow-up turns

1. First message: omit `chatId`.
2. Save `chatId` from the result.
3. Later messages: send the same `agent`, `endUserId`, and `chatId`.

## Options

- `platform.model` — one model. `platform.models` — allowed set. Do not send a model outside `models`.
- `platform.tools` — platform tool ids such as `sandbox_bash` or `gemini_decision_choose`.
- `capabilities` — escape hatch for drive quota, model auto-select, and media generation.
- `systemPrompt` — override for this call.
- `attachments` — `{ path }` values already uploaded to the chat. See the files skill.
- `tools` / `onToolRequest` — client tools. See the client-tools skill.
- `mode: "durable"` — workflow run where each tool call is a step. Default `"chat"` is the 20-minute run.
- `signal` — abort the request.

Omit `platform` to use the agent's saved models and tools.

## Do not

- Call Gobhi chat from the browser with the agent key.
- Start a new chat on every message when the user is continuing a thread.
- Treat stream tokens as permission to send messages. Sending requires the agent key on the server.
