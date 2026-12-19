import { createGobhi, GobhiError, type GobhiPlatformInput } from "gobhi-sdk";
import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  type UIMessage,
} from "ai";

export const maxDuration = 300;

type GobhiMetadata = {
  chatId?: string;
  runId?: string;
};

type ChatRequest = {
  messages?: UIMessage<GobhiMetadata>[];
  chatId?: string;
  endUserId?: string;
  /** Think harder and stream the model's reasoning. */
  thinking?: boolean;
};

function listEnv(name: string) {
  return (process.env[name] ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/** This app is a ChatGPT chat, so the model is pinned unless you override it. */
const DEFAULT_MODEL = "openai/gpt-6.2-sol";

function platformFromEnv(thinking: boolean): GobhiPlatformInput {
  const models = listEnv("GOBHI_MODELS");
  const tools = listEnv("GOBHI_TOOLS");
  return {
    ...(models.length > 1 ? { models } : { model: models[0] ?? DEFAULT_MODEL }),
    ...(tools.length > 0 ? { tools } : {}),
    // Gobhi snaps "none" to the lowest level on models that always think.
    settings: { reasoning: thinking ? "high" : "none" },
  };
}

function lastUserText(messages: UIMessage<GobhiMetadata>[] | undefined) {
  if (!messages) return "";
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role !== "user") continue;
    return message.parts
      .filter(
        (part): part is { type: "text"; text: string } => part.type === "text",
      )
      .map((part) => part.text)
      .join("")
      .trim();
  }
  return "";
}

function textId() {
  return crypto.randomUUID();
}

export async function POST(request: Request) {
  let body: ChatRequest;
  try {
    body = (await request.json()) as ChatRequest;
  } catch {
    return new Response("Send a JSON chat request.", { status: 400 });
  }

  const message = lastUserText(body.messages);
  if (!message) {
    return new Response("Message is required.", { status: 400 });
  }

  const apiKey = process.env.GOBHI_API_KEY?.trim();
  const agent = process.env.GOBHI_AGENT?.trim();
  if (!apiKey || !agent) {
    return new Response(
      "Set GOBHI_API_KEY (gb_agent_…) and GOBHI_AGENT in .env.local.",
      { status: 500 },
    );
  }

  const endUserId =
    body.endUserId?.trim() ||
    process.env.GOBHI_END_USER_ID?.trim() ||
    "example-user";
  const chatId = body.chatId?.trim() || undefined;
  const thinking = body.thinking === true;
  const baseURL = process.env.GOBHI_BASE_URL?.trim() || undefined;

  const gobhi = createGobhi({ apiKey, baseURL });
  const stream = createUIMessageStream<UIMessage<GobhiMetadata>>({
    execute: async ({ writer }) => {
      const metadata: GobhiMetadata = {};
      let openTextId: string | null = null;
      let openReasoningId: string | null = null;
      const pendingTools: string[] = [];
      let finished = false;

      const publish = (patch: GobhiMetadata) => {
        Object.assign(metadata, patch);
        writer.write({
          type: "message-metadata",
          messageMetadata: { ...metadata },
        });
      };

      const endReasoning = () => {
        if (!openReasoningId) return;
        writer.write({ type: "reasoning-end", id: openReasoningId });
        openReasoningId = null;
      };

      const endText = () => {
        endReasoning();
        if (!openTextId) return;
        writer.write({ type: "text-end", id: openTextId });
        openTextId = null;
      };

      const settleTools = () => {
        for (const toolCallId of pendingTools) {
          writer.write({
            type: "tool-output-available",
            toolCallId,
            output: { ok: true },
            dynamic: true,
          });
        }
        pendingTools.length = 0;
      };

      const failTools = (errorText: string) => {
        for (const toolCallId of pendingTools) {
          writer.write({
            type: "tool-output-error",
            toolCallId,
            errorText,
            dynamic: true,
          });
        }
        pendingTools.length = 0;
      };

      writer.write({ type: "start" });

      try {
        const result = gobhi.chat({
          agent,
          endUserId,
          message,
          chatId,
          platform: platformFromEnv(thinking),
          includeReasoning: thinking,
          signal: request.signal,
          tools: {
            getTime: {
              description: "Return the current time on the application server.",
              parameters: {
                type: "object",
                properties: {},
                additionalProperties: false,
              },
              execute: async () => ({ iso: new Date().toISOString() }),
            },
          },
        });

        for await (const part of result.fullStream) {
          if (part.type === "chat") {
            publish({ chatId: part.chatId });
          } else if (part.type === "run") {
            publish({ runId: part.runId });
          } else if (part.type === "reasoning-delta") {
            if (!openReasoningId) {
              openReasoningId = textId();
              writer.write({ type: "reasoning-start", id: openReasoningId });
            }
            writer.write({
              type: "reasoning-delta",
              id: openReasoningId,
              delta: part.textDelta,
            });
          } else if (part.type === "text-delta") {
            endReasoning();
            settleTools();
            if (!openTextId) {
              openTextId = textId();
              writer.write({ type: "text-start", id: openTextId });
            }
            writer.write({
              type: "text-delta",
              id: openTextId,
              delta: part.textDelta,
            });
          } else if (part.type === "tool-started") {
            endText();
            const toolCallId = part.idempotencyKey || textId();
            pendingTools.push(toolCallId);
            writer.write({
              type: "tool-input-available",
              toolCallId,
              toolName: part.tool,
              input: part.arguments ?? {},
              dynamic: true,
            });
          } else if (part.type === "finish") {
            endText();
            settleTools();
            publish({ chatId: part.chatId, runId: part.runId });
            writer.write({
              type: "finish",
              finishReason: "stop",
              messageMetadata: {
                chatId: part.chatId,
                runId: part.runId,
              },
            });
            finished = true;
          }
        }

        if (!finished && !request.signal.aborted) {
          endText();
          settleTools();
          writer.write({
            type: "finish",
            finishReason: "stop",
            messageMetadata: { ...metadata },
          });
        }
      } catch (error) {
        if (request.signal.aborted) return;
        endText();
        const errorText =
          error instanceof GobhiError
            ? error.message
            : error instanceof Error
              ? error.message
              : "The agent request failed.";
        failTools(errorText);
        writer.write({ type: "error", errorText });
      }
    },
    onError: (error) =>
      error instanceof Error ? error.message : "The agent request failed.",
  });

  return createUIMessageStreamResponse({ stream });
}
