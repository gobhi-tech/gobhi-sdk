# `gobhi-sdk`

Public Node client for the Gobhi Agent API. Gobhi owns chats, runs, files, and platform tools; your backend sends messages and optional client tools (`execute` or HITL).

This package is the only public surface. The dashboard, API server, and runtime stay in the private Gobhi backend.

## Install

The npm release is an early beta on the `beta` tag. It is not for production use.

```bash
npm install gobhi-sdk@beta
```

From GitHub (the `prepare` script builds `dist` on install):

```bash
npm install github:gobhi-tech/gobhi-sdk
```

Node 18 or newer.

## Quick start — chat

`chat()` returns an AI SDK–style stream result: consume `textStream` as tokens arrive, then `await` for `{ text, chatId, runId }`.

```ts
import { createGobhi } from "gobhi-sdk";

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

// Or typed events: chat | run | text-delta | tool-started | tool-completed | finish
// for await (const part of result.fullStream) { ... }

// Final payload (same object if you only `await gobhi.chat(...)`)
const { text, chatId, runId } = await result;
```

Omit `mode` or send `"chat"` for the default 20-minute run. Send `mode: "durable"` to run a workflow agent where each tool call is a step.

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

Use the agent's `gb_agent_…` key as `apiKey`. The client sends it as `gobhi-agent-api-key`, which identifies that agent. Never ship the key to browsers — mint `createStreamToken` for client-side reads instead.

## AI skills

This repo ships Agent Skills so Cursor, Claude, Codex, and other tools can implement Gobhi features in a client.

```bash
npx skills add gobhi-tech/gobhi-sdk
```

Or copy `skills/` into the app. Start with [`skills/gobhi/SKILL.md`](skills/gobhi/SKILL.md). The same skills are linked from `.agents/skills`, `.cursor/skills`, and `.claude/skills`.

| Skill                 | Use it to                                        |
| --------------------- | ------------------------------------------------ |
| `gobhi`               | Install the SDK and pick the right feature skill |
| `gobhi-chat`          | Stream a reply and continue a chat               |
| `gobhi-conversations` | List, open, and archive chats                    |
| `gobhi-files`         | Upload and attach chat files                     |
| `gobhi-client-tools`  | Add `execute` or HITL tools                      |
| `gobhi-browser`       | Mint stream tokens without exposing the API key  |
| `gobhi-nextjs`        | Build a Next.js chat UI                          |

## Examples

[`examples/next-js`](examples/next-js) is a Next.js chat app using [shadcn AI Elements](https://ui.shadcn.com/docs/ai-elements). It streams a Gobhi agent through `useChat`. Copy `.env.example` to `.env.local` and see that folder's README.

### Chat apps

Three more chat apps share that setup and pin a model. `chatgpt-chat` and `claude-chat` are one plain conversation each. `grok-bots` lets you make several Grok bots, each with its own persona and its own saved conversation.

| Folder                                  | Model                         | What it does                                                                                                                                                    |
| --------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`chatgpt-chat`](examples/chatgpt-chat) | `openai/gpt-5`                | Plain streaming chat pinned to an OpenAI model                                                                                                                  |
| [`claude-chat`](examples/claude-chat)   | `anthropic/claude-sonnet-5.5` | Plain streaming chat pinned to an Anthropic model                                                                                                               |
| [`grok-bots`](examples/grok-bots)       | `spacexai/grok-*`             | Many bots, one chat each, each with a BoopFace avatar that reacts to the chat. Bot list lives in local storage and the server validates every persona and model |

### Demo apps

Ten small public demos, each in its own folder with a frontend and a backend. Every demo calls Gobhi from its server, so the `gb_agent_…` key stays in `.env` and the browser only talks to the demo's own `/api/*` routes. Each folder has a README with setup steps and the agent tools to enable.

| Folder                                                      | Stack           | What it does                                                                |
| ----------------------------------------------------------- | --------------- | --------------------------------------------------------------------------- |
| [`inbox-triage-nextjs`](examples/inbox-triage-nextjs)       | Next.js         | Sorts a batch of emails into buckets with urgency and priority              |
| [`fraud-desk-nextjs`](examples/fraud-desk-nextjs)           | Next.js         | Scores messages for fraud and escalates the uncertain ones to a second pass |
| [`packet-splitter-nextjs`](examples/packet-splitter-nextjs) | Next.js         | Splits an uploaded PDF or text packet into typed documents                  |
| [`draft-scorer-vite`](examples/draft-scorer-vite)           | Vite + React    | Scores a draft on hook, clarity, specificity, and call to action            |
| [`call-coach-vite`](examples/call-coach-vite)               | Vite + React    | Coaches a sales call turn by turn with stage, objection, and close odds     |
| [`ad-teardown-vite`](examples/ad-teardown-vite)             | Vite + React    | Labels a swipe file of ads by hook, offer, call to action, and funnel stage |
| [`listing-finder-react`](examples/listing-finder-react)     | React + esbuild | Matches rental listings to a plain-language search                          |
| [`lead-desk-react`](examples/lead-desk-react)               | React + esbuild | Scores and routes inbound leads against an ideal customer                   |
| [`link-planner-html`](examples/link-planner-html)           | Plain HTML      | Suggests internal links with anchor text and exports a CSV                  |
| [`help-router-html`](examples/help-router-html)             | Plain HTML      | Picks the right help article and returns it word for word                   |

Each demo installs the published `gobhi-sdk` from npm (pinned to `0.1.0-beta.3`), so you can copy a folder out of this repo and it still works. Live runs also need the platform decision tools enabled on the agent and `AI_GATEWAY_API_KEY` on the Gobhi backend.

## Publish

```bash
npm test
npm publish
```

`publishConfig.access` is `public`, so the scoped package is not private on npm.
