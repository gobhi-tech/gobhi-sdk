import { describe, expect, it, vi } from "vitest";
import { createGobhi, GobhiError } from "./client.js";

function sseResponse(chunks: string[]) {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const enc = new TextEncoder();
      for (const chunk of chunks) controller.enqueue(enc.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

describe("createGobhi().chat", () => {
  it("streams text deltas then resolves final ChatResult", async () => {
    const fetchImpl = vi.fn(async () =>
      sseResponse([
        [
          "event: chat",
          'data: {"chat_id":"chat_1"}',
          "",
          "event: run",
          'data: {"run_id":"run_1"}',
          "",
          "event: message.delta",
          'data: {"delta":"Hel"}',
          "",
          "event: message.delta",
          'data: {"delta":"lo"}',
          "",
          "event: run.completed",
          'data: {"run_id":"run_1"}',
          "",
        ].join("\n"),
      ]),
    );

    const gobhi = createGobhi({
      apiKey: "secret",
      baseURL: "https://example.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    const result = gobhi.chat({
      agent: "agent_1",
      endUserId: "user_1",
      message: "hi",
    });

    const deltas: string[] = [];
    const partTypes: string[] = [];
    await Promise.all([
      (async () => {
        for await (const delta of result.textStream) deltas.push(delta);
      })(),
      (async () => {
        for await (const part of result.fullStream) partTypes.push(part.type);
      })(),
    ]);

    expect(deltas).toEqual(["Hel", "lo"]);
    expect(partTypes).toEqual([
      "chat",
      "run",
      "text-delta",
      "text-delta",
      "finish",
    ]);
    await expect(result).resolves.toEqual({
      text: "Hello",
      chatId: "chat_1",
      runId: "run_1",
    });
    expect(await result.text).toBe("Hello");
    expect(await result.chatId).toBe("chat_1");
    expect(await result.runId).toBe("run_1");
  });

  it("runs execute and posts tool-results", async () => {
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/tool-results")) {
          expect(JSON.parse(String(init?.body))).toMatchObject({
            run_id: "run_1",
            idempotency_key: "tool_1",
            output: { cart: [] },
          });
          return new Response(JSON.stringify({ ok: true }), { status: 201 });
        }
        return sseResponse([
          [
            "event: chat",
            'data: {"chat_id":"chat_1","created":true}',
            "",
            "event: run",
            'data: {"run_id":"run_1"}',
            "",
            "event: tool.started",
            'data: {"tool":"getCart","idempotency_key":"tool_1","arguments":{"userId":"u1"}}',
            "",
            "event: message.delta",
            'data: {"text":"Done"}',
            "",
            "event: run.completed",
            'data: {"run_id":"run_1"}',
            "",
          ].join("\n"),
        ]);
      },
    );

    const gobhi = createGobhi({
      apiKey: "secret",
      baseURL: "https://example.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    const result = await gobhi.chat({
      agent: "agent_1",
      endUserId: "user_1",
      message: "cart?",
      tools: {
        getCart: {
          description: "cart",
          parameters: {
            type: "object",
            properties: { userId: { type: "string" } },
          },
          execute: async () => ({ cart: [] }),
        },
      },
    });

    expect(result).toEqual({
      text: "Done",
      chatId: "chat_1",
      runId: "run_1",
    });
    expect(fetchImpl).toHaveBeenCalled();
  });

  it("surfaces platform tool start and completion on fullStream", async () => {
    const fetchImpl = vi.fn(async () =>
      sseResponse([
        [
          "event: chat",
          'data: {"chat_id":"chat_1"}',
          "",
          "event: run",
          'data: {"run_id":"run_1"}',
          "",
          "event: tool.started",
          'data: {"tool":"sandbox_bash","idempotency_key":"tool_9","arguments":{"command":"ls"}}',
          "",
          "event: tool.completed",
          'data: {"tool":"sandbox_bash","idempotency_key":"tool_9","output":{"ok":true}}',
          "",
          "event: message.delta",
          'data: {"text":"listed"}',
          "",
          "event: run.completed",
          'data: {"run_id":"run_1"}',
          "",
        ].join("\n"),
      ]),
    );

    const gobhi = createGobhi({
      apiKey: "secret",
      baseURL: "https://example.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    const result = gobhi.chat({
      agent: "agent_1",
      endUserId: "user_1",
      message: "list files",
    });

    const parts: string[] = [];
    for await (const part of result.fullStream) parts.push(part.type);

    expect(parts).toEqual([
      "chat",
      "run",
      "tool-started",
      "tool-completed",
      "text-delta",
      "finish",
    ]);
    await expect(result).resolves.toMatchObject({ text: "listed" });
  });

  it("sends models or one model, and tools as platform ids or client tools", async () => {
    let body: Record<string, unknown> | undefined;
    const fetchImpl = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return sseResponse([
          [
            "event: chat",
            'data: {"chat_id":"chat_1"}',
            "",
            "event: run",
            'data: {"run_id":"run_1"}',
            "",
            "event: run.completed",
            'data: {"run_id":"run_1"}',
            "",
          ].join("\n"),
        ]);
      },
    );

    const gobhi = createGobhi({
      apiKey: "secret",
      baseURL: "https://example.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    await gobhi.chat({
      agent: "agent_1",
      endUserId: "user_1",
      message: "hi",
      platform: {
        models: [
          "openai_gpt-4o",
          "claude_claude-sonnet-4-5",
          "google_gemini-2.5-flash",
        ],
        tools: [
          "openai_web_search",
          "claude_web_search",
          "google_google_search",
        ],
      },
    });

    expect(body).toMatchObject({
      message: "hi",
      end_user_id: "user_1",
      capabilities: {
        platform_models: [
          "openai_gpt-4o",
          "claude_claude-sonnet-4-5",
          "google_gemini-2.5-flash",
        ],
        platform_tools: [
          "openai_web_search",
          "claude_web_search",
          "google_google_search",
        ],
      },
    });
    expect(body).not.toHaveProperty("tools");
    expect(body).not.toHaveProperty("model");
    expect(body).not.toHaveProperty("mode");

    await gobhi.chat({
      agent: "agent_1",
      endUserId: "user_1",
      message: "hi",
      mode: "durable",
    });
    expect(body).toMatchObject({ mode: "durable" });

    await gobhi.chat({
      agent: "agent_1",
      endUserId: "user_1",
      message: "hi",
      platform: { model: "openai_gpt-4o" },
    });
    expect(body).toMatchObject({
      model: "openai_gpt-4o",
      capabilities: { platform_models: ["openai_gpt-4o"] },
    });
  });

  it("throws GobhiError on HTTP failure", async () => {
    const gobhi = createGobhi({
      apiKey: "secret",
      fetch: (async () =>
        new Response(JSON.stringify({ error: { message: "nope" } }), {
          status: 401,
        })) as unknown as typeof fetch,
    });

    const failed = gobhi.chat({
      agent: "agent_1",
      endUserId: "u",
      message: "hi",
    });
    await expect(failed).rejects.toBeInstanceOf(GobhiError);
    await expect(failed.text).rejects.toBeInstanceOf(GobhiError);
  });

  it("lists agent chats and gets a chat", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/agents/") && url.includes("/chats")) {
        expect(url).toContain("end_user_id=user_1");
        return Response.json({
          chats: [
            {
              id: "chat_1",
              agent_id: "agent_1",
              end_user_id: "user_1",
              title: "Hi",
              archived_at: null,
              updated_at: "2026-01-01T00:00:00.000Z",
              created_at: "2026-01-01T00:00:00.000Z",
            },
          ],
          next_cursor: null,
        });
      }
      if (url.includes("/v1/chats/chat_1")) {
        return Response.json({
          chat: {
            id: "chat_1",
            agent_id: "agent_1",
            end_user_id: "user_1",
            title: "Hi",
            archived_at: null,
            updated_at: "2026-01-01T00:00:00.000Z",
            created_at: "2026-01-01T00:00:00.000Z",
          },
        });
      }
      throw new Error(`unexpected ${url}`);
    });

    const gobhi = createGobhi({
      apiKey: "secret",
      baseURL: "https://example.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    const listed = await gobhi.listAgentChats({
      agent: "agent_1",
      endUserId: "user_1",
    });
    expect(listed.chats).toHaveLength(1);

    const got = await gobhi.getChat({ chatId: "chat_1" });
    expect(got.chat.id).toBe("chat_1");
  });

  it("uploads and lists files", async () => {
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (init?.method === "PUT" && url.includes("/files/uploads/doc.pdf")) {
          return Response.json(
            {
              file: {
                chat_id: "chat_1",
                path: "uploads/doc.pdf",
                content_type: "application/pdf",
                size_bytes: 4,
                storage_key: "k",
                created_at: "2026-01-01T00:00:00.000Z",
                uri: "gobhi://chat/chat_1/uploads/doc.pdf",
              },
            },
            { status: 201 },
          );
        }
        if (url.endsWith("/files")) {
          return Response.json({ files: [] });
        }
        throw new Error(`unexpected ${url}`);
      },
    );

    const gobhi = createGobhi({
      apiKey: "secret",
      baseURL: "https://example.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    const uploaded = await gobhi.uploadFile({
      chatId: "chat_1",
      path: "uploads/doc.pdf",
      contentType: "application/pdf",
      body: new Uint8Array([1, 2, 3, 4]),
    });
    expect(uploaded.file.path).toBe("uploads/doc.pdf");

    const listed = await gobhi.listFiles("chat_1");
    expect(listed.files).toEqual([]);
  });
});

describe("agent API key header", () => {
  it("sends gobhi-agent-api-key when the key identifies an agent", async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ agents: [] }), { status: 200 }),
    );
    const apiKey = `gb_agent_${"a".repeat(43)}`;
    const gobhi = createGobhi({
      apiKey,
      baseURL: "https://example.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    await gobhi.listChats();

    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers["gobhi-agent-api-key"]).toBe(apiKey);
    expect(headers.Authorization).toBe(`Bearer ${apiKey}`);
  });
});
