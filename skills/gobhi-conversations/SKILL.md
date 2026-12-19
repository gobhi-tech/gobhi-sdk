---
name: gobhi-conversations
description: List, open, archive, and page Gobhi chats and messages with gobhi-sdk. Use when building a Gobhi inbox, chat history, transcript loader, or archive flow in a client app.
---

# Gobhi conversations

All of these calls use the server-side Gobhi client. Scope lists by `endUserId`.

## List chats

Prefer `listAgentChats` when the app talks to one agent:

```ts
const { chats, next_cursor } = await gobhi.listAgentChats({
  agent: process.env.GOBHI_AGENT!,
  endUserId: "user_42",
  status: "active", // active | archived | all
  limit: 50,
});
```

Pass `next_cursor` back as `cursor` for the next page. Use `listChats({ endUserId })` only when listing across agents.

## Open a chat

```ts
const { chat, messages, next_cursor } = await gobhi.getChat({
  chatId,
  includeMessages: true,
  limit: 50,
});
```

Page older or newer messages with:

```ts
const page = await gobhi.listMessages({
  chatId,
  limit: 50,
  order: "asc",
  cursor,
});
```

Each message has `role`, `content`, and `parts`. File parts include `path` and `uri`.

## Create, archive, restore

```ts
const { chat } = await gobhi.createChat({
  agent: process.env.GOBHI_AGENT!,
  endUserId: "user_42",
  title: "Support",
});

await gobhi.archiveChat(chat.id);
await gobhi.unarchiveChat(chat.id);
```

Create an empty chat before the first upload when the user attaches a file and no chat exists yet.

## UI notes

- Show `title` when present, otherwise a preview of the latest message.
- Keep archived chats out of the default inbox (`status: "active"`).
- After `gobhi.chat()`, refresh the open transcript from `listMessages` or append the streamed assistant text.
