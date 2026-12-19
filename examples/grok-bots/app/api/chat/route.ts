import { GobhiError } from "gobhi-sdk";
import { parseBot, systemPromptFor, type BotConfig } from "@/lib/bots";
import {
  checkRate,
  cleanChatId,
  cleanEndUserId,
  fail,
  gobhiClient,
} from "@/lib/server";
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
  /** Name, persona, and model for this bot. Validated below. */
  bot?: unknown;
};

function listEnv(name: string) {
  return (process.env[name] ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Only platform tools come from env. The model comes from the validated bot. */
function toolsFromEnv(): string[] | undefined {
  const tools = listEnv("GOBHI_TOOLS");
  return tools.length > 0 ? tools : undefined;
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
    return Response.json(
      { error: "Send a JSON chat request." },
      { status: 400 },
    );
  }

  let bot: BotConfig;
  let client: ReturnType<typeof gobhiClient>;
  try {
    checkRate(request);
    bot = parseBot(body.bot);
    client = gobhiClient();
  } catch (error) {
    return fail(error);
  }

  const message = lastUserText(body.messages);
  if (!message) {
    return Response.json({ error: "Message is required." }, { status: 400 });
  }
  if (message.length > 8000) {
    return Response.json(
      { error: "Keep messages under 8000 characters." },
      { status: 400 },
    );
  }

  const chatId = cleanChatId(body.chatId) || undefined;
  if (!chatId) {
    return Response.json({ error: "Create the bot first." }, { status: 400 });
  }
  const endUserId = cleanEndUserId(body.endUserId);
  const { gobhi, agent } = client;

  const stream = createUIMessageStream<UIMessage<GobhiMetadata>>({
    execute: async ({ writer }) => {
      const metadata: GobhiMetadata = {};
      let openTextId: string | null = null;
      const pendingTools: string[] = [];
      let finished = false;

      const publish = (patch: GobhiMetadata) => {
        Object.assign(metadata, patch);
        writer.write({
          type: "message-metadata",
          messageMetadata: { ...metadata },
        });
      };

      const endText = () => {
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
          systemPrompt: systemPromptFor(bot),
          platform: { model: bot.model, tools: toolsFromEnv() },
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
          } else if (part.type === "text-delta") {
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
