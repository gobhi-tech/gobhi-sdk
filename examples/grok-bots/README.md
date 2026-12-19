# Grok bots

Make several Grok bots, each with its own name, persona, and model. Pick one in the sidebar and talk to it. Built with [shadcn AI Elements](https://ui.shadcn.com/docs/ai-elements) and `gobhi-sdk`.

## How it works

- **One bot is one Gobhi chat.** "New bot" calls `gobhi.createChat()` titled with the bot name. The chat holds the whole conversation, so the bot keeps its memory across reloads.
- **The browser keeps the bot list.** Name, persona, model, and chat id are saved in local storage. There is no database. Clearing site data forgets the bots, though their chats still exist in Gobhi.
- **Every turn sends the persona.** `app/api/chat` calls `gobhi.chat()` with `chatId`, `systemPrompt` (from the persona), and `platform.model`.
- **The server validates what the browser sends.** `lib/bots.ts` allows only the Grok models listed there, caps the name (40) and persona (2000) lengths, and the route also rate limits per IP. Tools come only from `GOBHI_TOOLS`, never from the browser.
- **History reloads from Gobhi.** Opening a bot calls `app/api/bots/[chatId]/messages`, which checks that the chat belongs to this browser's end user id first.
- **Each bot has a face.** Pick one of 12 [BoopFace](https://github.com/CX-ArtLab/BoopFace) avatars (MIT) when you make the bot. The choice is saved in local storage next to the persona and the server never sees it. `components/bot-face.tsx` maps what the chat is doing to a face expression:

  | State                       | Expression     |
  | --------------------------- | -------------- |
  | Opening a bot               | `wink`         |
  | You are typing              | `input`        |
  | Waiting for the first token | `waiting-spin` |
  | A Gobhi tool is running     | `waiting-wave` |
  | The reply is streaming      | `speaking`     |
  | Reply finished              | `success`      |
  | Request failed              | `failure`      |
  | You pressed stop            | `shake`        |

  The new-bot form has buttons to preview every state. Add a face by adding an entry to `AVATARS` in `lib/bots.ts`; any BoopFace head shape and skin number works.

- **Deleting a bot** removes it from local storage and archives the chat.

The agent key is read only in route handlers and never reaches the browser.

## Run

Install `gobhi-sdk` from npm and start the app:

```bash
cp .env.example .env.local
npm install
npm run dev
```

Fill in `GOBHI_API_KEY` and `GOBHI_AGENT`. Point `GOBHI_BASE_URL` at a local Gobhi backend or `https://www.gobhi.tech`.

## BoopFace files

BoopFace loads its skins with an `import()` whose URL is built at runtime, which Turbopack cannot bundle. So `scripts/copy-boopface.mjs` copies the npm package into `public/boopface` (after install and before `dev` and `build`), and the browser imports it from there. That folder is gitignored.

## Add a model

Add it to `GROK_MODELS` in `lib/bots.ts`. The form and the server check both read that list.
