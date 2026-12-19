# Gobhi chat (Next.js)

A streaming chat app built with [shadcn AI Elements](https://ui.shadcn.com/docs/ai-elements) and `gobhi-sdk`.

The page is a message thread: each turn is a Message inside Message Scroller, replies render as markdown, and tool calls show up as Trace rows. `app/api/chat` calls `gobhi.chat()` and turns the Gobhi stream into the AI SDK UI message stream that `useChat` reads.

## Run

From the SDK root, install and build once:

```bash
npm install
npm run build
```

Then, in this folder:

```bash
cp .env.example .env.local
npm install
npm run dev
```

Fill in `GOBHI_API_KEY` and `GOBHI_AGENT`. Point `GOBHI_BASE_URL` at a local Gobhi backend (`http://localhost:3000`) or `https://www.gobhi.tech`.

The key is read only in the route handler. Follow-up messages reuse the chat id Gobhi returns, and this browser keeps a stable end user id in local storage.

`getTime` is a client tool that runs in this Next.js process when the agent calls it. `GOBHI_MODELS` and `GOBHI_TOOLS` are optional and only narrow the agent's saved models and platform tools.
