import { createGobhi, type GobhiPlatformInput } from "gobhi-sdk";

export class ConfigError extends Error {}
export class InputError extends Error {}
export class ModelError extends Error {}

function list(name: string) {
  return (process.env[name] ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export type TaskOutput = {
  /** The JSON the agent returned. */
  data: unknown;
  /** Platform tool name to number of calls, for the on-screen trace. */
  toolCalls: Record<string, number>;
  chatId: string;
  runId: string;
};

/**
 * One Gobhi run: send a prompt, watch tool calls, return the JSON answer.
 * The agent key is read here, on the server, and nowhere else.
 */
export async function runTask(input: {
  prompt: string;
  /**
   * Platform tools this demo wants. GOBHI_TOOLS overrides the list.
   * Pass an empty array for a plain chat run that ignores GOBHI_TOOLS.
   */
  tools?: string[];
  signal?: AbortSignal;
}): Promise<TaskOutput> {
  const apiKey = process.env.GOBHI_API_KEY?.trim();
  const agent = process.env.GOBHI_AGENT?.trim();
  if (!apiKey || !agent) {
    throw new ConfigError(
      "Set GOBHI_API_KEY (gb_agent_…) and GOBHI_AGENT in .env.local.",
    );
  }

  const gobhi = createGobhi({
    apiKey,
    baseURL: process.env.GOBHI_BASE_URL?.trim() || undefined,
  });

  const envTools = list("GOBHI_TOOLS");
  const tools =
    input.tools?.length === 0
      ? []
      : envTools.length > 0
        ? envTools
        : (input.tools ?? []);
  const models = list("GOBHI_MODELS");
  const platform: GobhiPlatformInput = {
    ...(models.length === 1 ? { model: models[0] } : {}),
    ...(models.length > 1 ? { models } : {}),
    ...(tools.length > 0 ? { tools } : {}),
  };

  const result = gobhi.chat({
    agent,
    endUserId: process.env.GOBHI_END_USER_ID?.trim() || "demo-user",
    message: input.prompt,
    platform: Object.keys(platform).length > 0 ? platform : undefined,
    signal: input.signal,
  });

  // Older gobhi-sdk builds leave `text` unhandled when the stream fails.
  result.text.catch(() => {});

  const toolCalls: Record<string, number> = {};
  for await (const part of result.fullStream) {
    if (part.type === "tool-started") {
      toolCalls[part.tool] = (toolCalls[part.tool] ?? 0) + 1;
    }
  }
  const { text, chatId, runId } = await result;
  return { data: parseJson(text), toolCalls, chatId, runId };
}

/** Pull a JSON value out of a model reply, with or without a code fence. */
export function parseJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidate = (fenced?.[1] ?? text).trim();
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.search(/[[{]/);
    const end = Math.max(
      candidate.lastIndexOf("}"),
      candidate.lastIndexOf("]"),
    );
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        // fall through
      }
    }
  }
  throw new ModelError("The agent did not return JSON. Run it again.");
}
