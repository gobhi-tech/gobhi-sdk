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

  it("passes agent_id on chat, file, and stream-token calls when agent is set", async () => {
    const seenUrls: string[] = [];
    let streamBody: Record<string, unknown> | undefined;
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        seenUrls.push(url);
        if (url.endsWith("/v1/stream-tokens")) {
          streamBody = JSON.parse(String(init?.body)) as Record<
            string,
            unknown
          >;
          return Response.json({
            token: "tok_1",
            expires_at: "2026-01-01T00:01:00.000Z",
            chat_id: "chat_1",
          });
        }
        if (url.includes("/files/uploads/doc.pdf") && init?.method === "GET") {
          return new Response(new Uint8Array([9, 8]), {
            status: 200,
            headers: { "Content-Type": "application/pdf" },
          });
        }
        if (url.includes("/files/uploads/doc.pdf") && init?.method === "PUT") {
          return Response.json(
            {
              file: {
                chat_id: "chat_1",
                path: "uploads/doc.pdf",
                content_type: "application/pdf",
                size_bytes: 2,
                storage_key: "k",
                created_at: "2026-01-01T00:00:00.000Z",
                uri: "gobhi://chat/chat_1/uploads/doc.pdf",
              },
            },
            { status: 201 },
          );
        }
        if (url.includes("/files")) return Response.json({ files: [] });
        if (url.includes("/messages")) {
          return Response.json({ messages: [], next_cursor: null });
        }
        if (url.includes("/v1/chats?agent_id=")) {
          return Response.json({ chats: [] });
        }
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
      },
    );

    const gobhi = createGobhi({
      apiKey: "platform_secret",
      baseURL: "https://example.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    await gobhi.listChats({ agent: "agent_1", endUserId: "user_1" });
    await gobhi.getChat({ chatId: "chat_1", agent: "agent_1" });
    await gobhi.listMessages({ chatId: "chat_1", agent: "agent_1" });
    await gobhi.archiveChat("chat_1", { agent: "agent_1" });
    await gobhi.unarchiveChat("chat_1", { agent: "agent_1" });
    await gobhi.listFiles("chat_1", { agent: "agent_1" });
    await gobhi.uploadFile({
      chatId: "chat_1",
      agent: "agent_1",
      path: "uploads/doc.pdf",
      body: new Uint8Array([1, 2]),
    });
    await gobhi.downloadFile({
      chatId: "chat_1",
      agent: "agent_1",
      path: "uploads/doc.pdf",
    });
    await gobhi.createStreamToken({
      chatId: "chat_1",
      endUserId: "user_1",
      agent: "agent_1",
    });

    expect(seenUrls).toEqual([
      "https://example.test/v1/chats?agent_id=agent_1&end_user_id=user_1",
      "https://example.test/v1/chats/chat_1?agent_id=agent_1",
      "https://example.test/v1/chats/chat_1/messages?agent_id=agent_1",
      "https://example.test/v1/chats/chat_1/archive?agent_id=agent_1",
      "https://example.test/v1/chats/chat_1/unarchive?agent_id=agent_1",
      "https://example.test/v1/chats/chat_1/files?agent_id=agent_1",
      "https://example.test/v1/chats/chat_1/files/uploads/doc.pdf?agent_id=agent_1",
      "https://example.test/v1/chats/chat_1/files/uploads/doc.pdf?agent_id=agent_1",
      "https://example.test/v1/stream-tokens",
    ]);
    expect(streamBody).toEqual({
      chat_id: "chat_1",
      end_user_id: "user_1",
      agent_id: "agent_1",
    });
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

describe("model settings", () => {
  const doneStream = () =>
    sseResponse([
      [
        "event: chat",
        'data: {"chat_id":"chat_1"}',
        "",
        "event: run",
        'data: {"run_id":"run_1"}',
        "",
        "event: message.reasoning.delta",
        'data: {"text":"Think"}',
        "",
        "event: message.reasoning.delta",
        'data: {"text":"ing"}',
        "",
        "event: message.delta",
        'data: {"delta":"Answer"}',
        "",
        "event: run.completed",
        'data: {"run_id":"run_1"}',
        "",
      ].join("\n"),
    ]);

  it("sends settings as capabilities.model_settings and include_reasoning", async () => {
    const fetchImpl = vi.fn(async () => doneStream());
    const gobhi = createGobhi({
      apiKey: "secret",
      baseURL: "https://example.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    const result = gobhi.chat({
      agent: "agent_1",
      endUserId: "user_1",
      message: "hi",
      includeReasoning: true,
      platform: {
        models: ["anthropic/claude-sonnet-5.5", "openai/gpt-6-luna"],
        settings: { reasoning: "low", temperature: 0.3 },
        modelSettings: {
          "anthropic/claude-sonnet-5.5": {
            reasoning: "high",
            maxOutputTokens: 16000,
            topP: 0.9,
          },
        },
      },
    });

    const reasoning: string[] = [];
    const parts: string[] = [];
    await Promise.all([
      (async () => {
        for await (const delta of result.reasoningStream) reasoning.push(delta);
      })(),
      (async () => {
        for await (const part of result.fullStream) parts.push(part.type);
      })(),
    ]);
    await expect(result).resolves.toMatchObject({ text: "Answer" });

    expect(reasoning).toEqual(["Think", "ing"]);
    expect(parts).toEqual([
      "chat",
      "run",
      "reasoning-delta",
      "reasoning-delta",
      "text-delta",
      "finish",
    ]);

    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit | undefined;
    const body = JSON.parse(String(init?.body));
    expect(body.include_reasoning).toBe(true);
    expect(body.capabilities).toEqual({
      platform_models: ["anthropic/claude-sonnet-5.5", "openai/gpt-6-luna"],
      model_settings: {
        default: { reasoning: "low", temperature: 0.3 },
        models: {
          "anthropic/claude-sonnet-5.5": {
            reasoning: "high",
            max_output_tokens: 16000,
            top_p: 0.9,
          },
        },
      },
    });
  });

  it("omits model settings and include_reasoning when unset", async () => {
    const fetchImpl = vi.fn(async () => doneStream());
    const gobhi = createGobhi({
      apiKey: "secret",
      baseURL: "https://example.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    await gobhi.chat({ agent: "agent_1", endUserId: "user_1", message: "hi" });

    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit | undefined;
    const body = JSON.parse(String(init?.body));
    expect(body.include_reasoning).toBeUndefined();
    expect(body.capabilities).toBeUndefined();
  });

  it("rejects modelSettings keys outside platform.models", () => {
    const gobhi = createGobhi({
      apiKey: "secret",
      baseURL: "https://example.test",
      fetch: vi.fn() as unknown as typeof fetch,
    });

    expect(() =>
      gobhi.chat({
        agent: "agent_1",
        endUserId: "user_1",
        message: "hi",
        platform: {
          model: "openai/gpt-6-luna",
          modelSettings: {
            "anthropic/claude-sonnet-5.5": { reasoning: "high" },
          },
        },
      }),
    ).toThrow(GobhiError);
  });

  it("lists models with an optional provider filter", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        models: [
          {
            id: "anthropic/claude-sonnet-5.5",
            settings: { reasoning: ["low", "high"], thinking_toggle: false },
          },
        ],
      }),
    );
    const gobhi = createGobhi({
      apiKey: "secret",
      baseURL: "https://example.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    const { models } = await gobhi.models.list({ provider: "anthropic" });
    expect(models[0]?.id).toBe("anthropic/claude-sonnet-5.5");
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe(
      "https://example.test/v1/models?provider=anthropic",
    );
  });
});

function sse(events: Array<[string, unknown]>) {
  return sseResponse([
    events
      .map(
        ([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n`,
      )
      .join("\n") + "\n",
  ]);
}

describe("createGobhi().completions.create", () => {
  it("streams a completion and resolves text, model and usage", async () => {
    const fetchImpl = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        sse([
          ["run", { run_id: "run_c1" }],
          ["message.delta", { delta: "Bonjour" }],
          [
            "message.completed",
            {
              text: "Bonjour",
              gateway_model: "openai/gpt-6-luna",
              finish_reason: "stop",
              usage: {
                input_tokens: 12,
                output_tokens: 3,
                reasoning_tokens: 0,
                cached_input_tokens: 4,
                cost_usd: 0.0001,
              },
            },
          ],
          ["run.completed", { run_id: "run_c1" }],
        ]),
    );
    const gobhi = createGobhi({
      apiKey: "gb_agent_secret",
      baseURL: "https://example.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    const result = gobhi.completions.create({
      agent: "agent_1",
      prompt: "Say hello in French",
      platform: { model: "openai/gpt-6-luna", settings: { reasoning: "low" } },
      metadata: { source: "test" },
    });

    const parts: string[] = [];
    for await (const part of result.fullStream) parts.push(part.type);
    expect(parts).toEqual(["run", "text-delta", "finish"]);

    await expect(result).resolves.toEqual({
      text: "Bonjour",
      runId: "run_c1",
      model: "openai/gpt-6-luna",
      finishReason: "stop",
      usage: {
        inputTokens: 12,
        outputTokens: 3,
        reasoningTokens: 0,
        cachedInputTokens: 4,
        costUsd: 0.0001,
      },
    });

    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(String(url)).toBe(
      "https://example.test/v1/agents/agent_1/completions?stream=1",
    );
    expect(JSON.parse(String(init?.body))).toEqual({
      prompt: "Say hello in French",
      metadata: { source: "test" },
      model: "openai/gpt-6-luna",
      capabilities: {
        platform_models: ["openai/gpt-6-luna"],
        model_settings: { default: { reasoning: "low" } },
      },
    });
  });

  it("runs client tools during a completion", async () => {
    const posted: unknown[] = [];
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).includes("/tool-results")) {
          posted.push(JSON.parse(String(init?.body)));
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        return sse([
          ["run", { run_id: "run_c2" }],
          [
            "tool.started",
            { tool: "lookup", idempotency_key: "k1", arguments: { id: 7 } },
          ],
          ["message.completed", { text: "Found it" }],
          ["run.completed", { run_id: "run_c2" }],
        ]);
      },
    );
    const gobhi = createGobhi({
      apiKey: "gb_agent_secret",
      baseURL: "https://example.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    const result = await gobhi.completions.create({
      agent: "agent_1",
      messages: [{ role: "user", content: "Find order 7" }],
      tools: {
        lookup: {
          description: "Look up an order",
          parameters: { type: "object" },
          execute: async (args) => ({ order: args.id, status: "shipped" }),
        },
      },
    });

    expect(result.text).toBe("Found it");
    expect(result.usage).toBeNull();
    expect(posted).toEqual([
      {
        run_id: "run_c2",
        idempotency_key: "k1",
        output: { order: 7, status: "shipped" },
      },
    ]);
  });

  it("rejects input with both or neither prompt and messages", () => {
    const gobhi = createGobhi({ apiKey: "gb_agent_secret" });
    expect(() => gobhi.completions.create({ agent: "agent_1" })).toThrow(
      "Send either prompt or messages",
    );
    expect(() =>
      gobhi.completions.create({
        agent: "agent_1",
        prompt: "a",
        messages: [{ role: "user", content: "b" }],
      }),
    ).toThrow(GobhiError);
  });
});

describe("createGobhi().decisions", () => {
  function decisionClient(response: Record<string, unknown>) {
    const fetchImpl = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify(response), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const gobhi = createGobhi({
      apiKey: "gb_agent_secret",
      baseURL: "https://example.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });
    return { gobhi, fetchImpl };
  }

  it("yesOrNo maps camelCase input and the response", async () => {
    const { gobhi, fetchImpl } = decisionClient({
      id: "run_d1",
      object: "decision",
      type: "yes_or_no",
      model: "openai/gpt-6-decide",
      answer: { probability: 0.82, yes: true },
      usage: { input_tokens: 120, output_tokens: 2, cost_usd: 0.0004 },
    });

    const result = await gobhi.decisions.yesOrNo({
      agent: "agent_1",
      state: { order: 42 },
      question: "Refund?",
      yesMeans: "Refund now",
      provider: "gemini",
      endUserId: "user_1",
    });

    expect(result).toEqual({
      runId: "run_d1",
      type: "yes_or_no",
      model: "openai/gpt-6-decide",
      answer: { probability: 0.82, yes: true },
      usage: { inputTokens: 120, outputTokens: 2, costUsd: 0.0004 },
    });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(String(url)).toBe(
      "https://example.test/v1/agents/agent_1/decisions",
    );
    expect(JSON.parse(String(init?.body))).toEqual({
      type: "yes_or_no",
      yes_means: "Refund now",
      state: { order: 42 },
      question: "Refund?",
      provider: "gemini",
      end_user_id: "user_1",
    });
  });

  it("choose and score send their own fields", async () => {
    const { gobhi, fetchImpl } = decisionClient({
      id: "run_d2",
      type: "choose",
      model: "m",
      answer: { choice: "refund", probabilities: { refund: 1 } },
      usage: { input_tokens: 1, output_tokens: 1, cost_usd: null },
    });

    await gobhi.decisions.choose({
      agent: "agent_1",
      state: "Broken package",
      question: "What now?",
      options: { refund: "Refund", replace: "Replace" },
    });
    await gobhi.decisions.score({
      agent: "agent_1",
      state: "Angry customer",
      question: "Urgency?",
      levels: ["Low", "High"],
      model: "google/gemini-decision-1",
    });

    const bodies = fetchImpl.mock.calls.map(([, init]) =>
      JSON.parse(String(init?.body)),
    );
    expect(bodies[0]).toMatchObject({
      type: "choose",
      options: { refund: "Refund", replace: "Replace" },
    });
    expect(bodies[1]).toMatchObject({
      type: "score",
      levels: ["Low", "High"],
      model: "google/gemini-decision-1",
    });
  });
});
