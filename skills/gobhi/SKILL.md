---
name: gobhi
description: Implement Gobhi Agent API features in a client app with gobhi-sdk. Use when adding Gobhi chat, completions, decisions, conversations, files, client tools, stream tokens, or a Next.js Gobhi UI, or when the user mentions Gobhi, gobhi-sdk, gb_agent keys, or the Gobhi Agent API.
---

# Gobhi client skills

Use `gobhi-sdk` for every Gobhi client feature. Do not invent a second HTTP client unless the SDK cannot do the job.

## Pick a skill

| Task                                            | Skill                                                  |
| ----------------------------------------------- | ------------------------------------------------------ |
| Send a message, stream a reply, continue a chat | [gobhi-chat](../gobhi-chat/SKILL.md)                   |
| One-off completion or yes/no, choose, score     | [gobhi-completions](../gobhi-completions/SKILL.md)     |
| List, open, archive chats and page messages     | [gobhi-conversations](../gobhi-conversations/SKILL.md) |
| Upload, attach, list, or download chat files    | [gobhi-files](../gobhi-files/SKILL.md)                 |
| Add app tools the agent can call                | [gobhi-client-tools](../gobhi-client-tools/SKILL.md)   |
| Let a browser read a chat without the API key   | [gobhi-browser](../gobhi-browser/SKILL.md)             |
| Build a Next.js chat UI                         | [gobhi-nextjs](../gobhi-nextjs/SKILL.md)               |

Read the matching skill before writing code. If the app has no Gobhi client yet, start with the setup below.

## Setup

```bash
npm install gobhi-sdk@beta
```

Node 18 or newer. Create the client only on a server:

```ts
import { createGobhi } from "gobhi-sdk";

export const gobhi = createGobhi({
  apiKey: process.env.GOBHI_API_KEY!,
  // baseURL: process.env.GOBHI_BASE_URL, // default https://www.gobhi.tech
});
```

- `GOBHI_API_KEY` is the agent key `gb_agent_…`. It identifies one agent.
- Never put that key in browser code, mobile apps, or public env vars.
- `GOBHI_AGENT` is the agent id or slug from the dashboard.
- Catch `GobhiError` and surface `error.message`. Do not log the API key.

## Rules

1. Keep `endUserId` stable for the same person.
2. Pass the returned `chatId` on later turns of the same conversation.
3. `platform.models` and `platform.tools` can only narrow the agent's saved capabilities.
4. Runs last up to 20 minutes. Honor request abort signals.
5. Prefer the public example in `examples/next-js` when building a web chat.
