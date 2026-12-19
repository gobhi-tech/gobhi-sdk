---
name: gobhi-files
description: Upload, attach, list, and download Gobhi chat files with gobhi-sdk. Use when a client needs Gobhi attachments, PDFs, images, gobhi file paths, or chat file downloads.
---

# Gobhi files

Files belong to one chat. Upload first, then reference the path on the next `chat()` call.

## Upload

If the conversation has no chat yet, create one:

```ts
const { chat } = await gobhi.createChat({
  agent: process.env.GOBHI_AGENT!,
  endUserId: "user_42",
});

await gobhi.uploadFile({
  chatId: chat.id,
  path: "uploads/doc.pdf",
  contentType: "application/pdf",
  body: pdfBytes, // Buffer | Uint8Array | Blob | ReadableStream
});
```

- Paths are chat-relative, such as `uploads/doc.pdf`.
- Max upload size is 25MB.
- Keep the returned `file.path` for attachments and downloads.

## Use a file in chat

```ts
await gobhi.chat({
  agent: process.env.GOBHI_AGENT!,
  endUserId: "user_42",
  chatId: chat.id,
  message: "Summarize this PDF",
  attachments: [{ path: "uploads/doc.pdf" }],
});
```

## List and download

```ts
const { files } = await gobhi.listFiles(chat.id);

const file = await gobhi.downloadFile({
  chatId: chat.id,
  path: "uploads/doc.pdf",
});
// file.bytes, file.contentType, file.filename
```

Assistant messages can include file parts with `path` and `uri`. Download those paths with the same chat id.

## Browser uploads

Do not upload with the agent key from the browser. Send the file to your server, then call `uploadFile` there. A stream token can download a chat file; it cannot start a billed run.
