---
name: gobhi-nextjs
description: Build a Next.js Gobhi chat UI with gobhi-sdk and the AI SDK useChat hook. Use when adding a Gobhi chat page, Next.js route handler, streaming markdown replies, or tool traces to a Next.js app.
---

# Gobhi Next.js chat

Copy the public example at `examples/next-js` when possible. The browser talks to your route. The route talks to Gobhi.

## Environment

Server-only:

```bash
GOBHI_API_KEY=gb_agent_…
GOBHI_AGENT=agent_123
GOBHI_BASE_URL=https://www.gobhi.tech
```

Never use `NEXT_PUBLIC_` for the API key.

## Route handler

`app/api/chat/route.ts` should:

1. Read the last user text from the `useChat` messages.
2. Call `gobhi.chat({ agent, endUserId, message, chatId, signal })`.
3. Convert `fullStream` into an AI SDK UI message stream.
4. Return that stream to the browser.

Map parts like this:

- `chat` / `run` → message metadata `{ chatId, runId }`
- `text-delta` → `text-start` then `text-delta`
- `tool-started` → `tool-input-available`
- `tool-completed` or the next text → close the pending tool
- `finish` → `finish` with `chatId` and `runId`

See `examples/next-js/app/api/chat/route.ts` for the working converter.

## Page

- Use `useChat` from `@ai-sdk/react`.
- Keep a stable `endUserId` in `localStorage` or from the signed-in user.
- After the first reply, send the metadata `chatId` on the next request.
- Render assistant text as markdown. Show tool calls as a trace, not as raw JSON unless asked.

## Client tools

Define `tools` inside the route handler so `execute` runs on the server. The example `getTime` tool is the pattern.

## Checklist

- [ ] API key is read only in the route or another server module
- [ ] Follow-up turns reuse `chatId`
- [ ] Aborting the browser request passes `request.signal` into `gobhi.chat`
- [ ] `GobhiError` becomes a visible chat error, not a blank stream
