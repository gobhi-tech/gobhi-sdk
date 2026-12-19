# Claude chat

A streaming Claude chat built with [shadcn AI Elements](https://ui.shadcn.com/docs/ai-elements) and `gobhi-sdk`. It is one conversation with one pinned model: `anthropic/claude-sonnet-5.5`. No bots, no personas.

`app/api/chat` calls `gobhi.chat()` with `platform.model` set to the pinned model, and turns the Gobhi stream into the AI SDK UI message stream that `useChat` reads. Replies render as markdown and tool calls show up as trace rows.

## Run

Install `gobhi-sdk` from npm and start the app:

```bash
cp .env.example .env.local
npm install
npm run dev
```

Fill in `GOBHI_API_KEY` and `GOBHI_AGENT`. Point `GOBHI_BASE_URL` at a local Gobhi backend or `https://www.gobhi.tech`.

The key is read only in the route handler and never reaches the browser. Follow-up messages reuse the chat id Gobhi returns, and "New chat" starts a fresh conversation.

## Change the model

Set `GOBHI_MODELS` in `.env.local`, for example `GOBHI_MODELS=anthropic/claude-haiku-5.5`. Several comma-separated ids enable fallbacks. `GOBHI_TOOLS` optionally adds platform tools.
