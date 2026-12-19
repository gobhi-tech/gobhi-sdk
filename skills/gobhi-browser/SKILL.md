---
name: gobhi-browser
description: Give a browser or mobile client safe Gobhi chat access with stream tokens. Use when a frontend must read Gobhi messages, SSE, or files without exposing the gb_agent API key.
---

# Gobhi browser access

The agent key stays on the server. A browser may receive a short-lived stream token for one chat.

## Mint a token on the server

```ts
const { token, expires_at } = await gobhi.createStreamToken({
  chatId: "chat_123",
  endUserId: "user_42",
});
```

Send `token` and `expires_at` to the authenticated end user. Do not send `GOBHI_API_KEY`.

## What a stream token can do

A stream token is scoped to one chat. It can read, stream, and download. It cannot append a message or start a billed run.

Typical split:

1. Browser asks your server to send a message.
2. Server calls `gobhi.chat()` with the agent key.
3. Browser may use a stream token only for read/download follow-up, or your server proxies the stream.

The Next.js example proxies the stream through `app/api/chat` and never exposes the agent key. Prefer that pattern unless the product specifically needs direct browser reads.

## Do not

- Put `gb_agent_…` in `NEXT_PUBLIC_*`, localStorage, or client bundles.
- Use a stream token to call `chat()`, upload with write access you have not designed, or submit tool results from an untrusted client without your server checking the user.
- Reuse one token across chats or users.
