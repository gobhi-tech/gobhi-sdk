---
name: gobhi-client-tools
description: Add Gobhi client tools that run in the app process or wait for a human. Use when implementing Gobhi function calling, execute handlers, HITL approval, onToolRequest, or submitToolResult.
---

# Gobhi client tools

Client tools run in the customer's process. Platform tools such as `sandbox_bash` are enabled with `platform.tools` and do not belong in this map.

## Tools that run immediately

Give the tool an `execute` function. `gobhi.chat()` runs it and posts the result.

```ts
const result = gobhi.chat({
  agent: process.env.GOBHI_AGENT!,
  endUserId: "user_42",
  message: "What's in my cart?",
  tools: {
    getCart: {
      description: "Return the user's cart",
      parameters: {
        type: "object",
        properties: { userId: { type: "string" } },
        required: ["userId"],
      },
      execute: async ({ userId }) => {
        return { items: [] };
      },
    },
  },
});
```

`parameters` is a JSON Schema object. Keep names stable; the model calls the tool by that name.

## Human-in-the-loop

Omit `execute` and handle the request yourself:

```ts
const result = gobhi.chat({
  agent: process.env.GOBHI_AGENT!,
  endUserId: "user_42",
  message: "Refund this order",
  tools: {
    approveRefund: {
      description: "Ask a person to approve a refund",
      parameters: {
        type: "object",
        properties: { orderId: { type: "string" } },
        required: ["orderId"],
      },
    },
  },
  onToolRequest: async ({ name, arguments: args, runId, idempotencyKey }) => {
    // Show the request in your UI, then return the output.
    return { approved: true };
  },
});
```

If the approval happens later, outside `chat()`, post it with:

```ts
await gobhi.submitToolResult({
  runId,
  idempotencyKey,
  output: { approved: true },
});
```

Use the `idempotencyKey` from `tool-started` on `fullStream` or from `onToolRequest`. Do not invent a new key.

## Rules

- Client tools and webhooks can wait for most of the 20-minute run.
- Return JSON-serializable output.
- Throw or return a clear error object when the tool fails; do not hang without posting a result.
- Show tool start and completion from `fullStream` if the UI needs a trace.
