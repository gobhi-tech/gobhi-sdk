# `@gobhi/sdk`

Public Node client for the Gobhi Agent API. Gobhi owns chats, runs, files, and platform tools; your backend sends messages and optional client tools (`execute` or HITL).

This package is the only public surface. The dashboard, API server, and runtime stay in the private Gobhi backend.

## Install

From npm, once published:

```bash
npm install @gobhi/sdk
```

From GitHub (the `prepare` script builds `dist` on install):

```bash
npm install github:gobhi-tech/gobhi-sdk
```

Node 18 or newer.

## Quick start — chat

`chat()` returns an AI SDK–style stream result: consume `textStream` as tokens arrive, then `await` for `{ text, chatId, runId }`.

```ts
import { createGobhi } from "@gobhi/sdk";

const gobhi = createGobhi({
  apiKey: process.env.GOBHI_API_KEY!,
  // baseURL: "http://localhost:3000",
});

const result = gobhi.chat({
  agent: "agent_123",
  endUserId: "user_42",
  message: "What's in my cart?",
  platform: {
    // n+ models
    models: ["openai_gpt-4o-mini"],
    // 100+ tools to make most from tools
    tools: ["sandbox_bash"],
  },
  tools: {
    getCart: {
      description: "Return the user's cart",
      parameters: {
        type: "object",
        properties: { userId: { type: "string" } },
        required: ["userId"],
      },
      execute: async ({ userId }) => ({ items: [] }),
    },
  },
});

// Stream tokens as they arrive
for await (const delta of result.textStream) {
  process.stdout.write(delta);
}

// Or typed events: chat | run | text-delta | tool-started | finish
// for await (const part of result.fullStream) { ... }

// Final payload (same object if you only `await gobhi.chat(...)`)
const { text, chatId, runId } = await result;
```

## Chats & messages

```ts
// List chats for an end user on one agent
const { chats, next_cursor } = await gobhi.listAgentChats({
  agent: "agent_123",
  endUserId: "user_42",
  status: "active",
  limit: 50,
});

// Or across agents
await gobhi.listChats({ endUserId: "user_42" });

// Create empty chat (e.g. before file upload)
const { chat } = await gobhi.createChat({
  agent: "agent_123",
  endUserId: "user_42",
  title: "Support",
});

// Metadata (+ optional first message page)
await gobhi.getChat({ chatId: chat.id, includeMessages: true, limit: 50 });

// Paginate messages
const page = await gobhi.listMessages({
  chatId: chat.id,
  limit: 50,
  order: "asc",
});

await gobhi.archiveChat(chat.id);
await gobhi.unarchiveChat(chat.id);
```

## Files

```ts
const { chat } = await gobhi.createChat({
  agent: "agent_123",
  endUserId: "user_42",
});

await gobhi.uploadFile({
  chatId: chat.id,
  path: "uploads/doc.pdf",
  contentType: "application/pdf",
  body: pdfBytes, // Buffer | Uint8Array | Blob | ReadableStream
});

const { files } = await gobhi.listFiles(chat.id);

const file = await gobhi.downloadFile({
  chatId: chat.id,
  path: "uploads/doc.pdf",
});
// file.bytes, file.contentType, file.filename

// Reference uploaded paths on the next chat turn
await gobhi.chat({
  agent: "agent_123",
  endUserId: "user_42",
  chatId: chat.id,
  message: "Summarize this PDF",
  attachments: [{ path: "uploads/doc.pdf" }],
});
```

## Stream tokens & tool results

```ts
// Short-lived token for end-user clients (SSE / downloads)
const { token, expires_at } = await gobhi.createStreamToken({
  chatId: "chat_123",
  endUserId: "user_42",
});

// Manual HITL / async tool completion (also used internally by chat())
await gobhi.submitToolResult({
  runId: "run_123",
  idempotencyKey: "tool_…",
  output: { approved: true },
});
```

Runs last up to **20 minutes**. Client/HITL and async webhook tools may take most of that window before posting `/v1/tool-results`.

## Auth

Use your project API secret as `apiKey` (`Authorization: Bearer …`). Never ship the secret to browsers — mint `createStreamToken` for client-side reads instead.

## Publish

```bash
npm test
npm publish
```

`publishConfig.access` is `public`, so the scoped package is not private on npm.
