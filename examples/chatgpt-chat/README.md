# ChatGPT chat

A streaming ChatGPT chat built with [shadcn AI Elements](https://ui.shadcn.com/docs/ai-elements) and `gobhi-sdk`. It is one conversation with one pinned model: `openai/gpt-6.2-sol`. No bots, no personas.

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

## Thinking

The **Think** button in the composer toggles reasoning. When on, the route sends `platform.settings: { reasoning: "high" }` with `includeReasoning: true` and streams the model's thinking into a collapsible "Thought" row above the reply. When off, it sends `reasoning: "none"`. GPT-6.2 Sol always reasons a little, so Gobhi snaps that to `low` and reports it as a `run.notice`. Models that can turn thinking off, like `openai/gpt-6-luna`, skip it.

This needs a `gobhi-sdk` release with `platform.settings` and `includeReasoning` (`0.1.0-beta.4` or newer).

## Change the model

Set `GOBHI_MODELS` in `.env.local`, for example `GOBHI_MODELS=openai/gpt-6-luna`. Several comma-separated ids enable fallbacks. `GOBHI_TOOLS` optionally adds platform tools.
