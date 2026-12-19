import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createGobhi } from "gobhi-sdk";

export class ConfigError extends Error {}
export class InputError extends Error {}
export class ModelError extends Error {}

/** Load .env from the project root. Real environment variables win. */
export function loadEnv() {
  const file = fileURLToPath(new URL("../.env", import.meta.url));
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match || line.trimStart().startsWith("#")) continue;
    const value = match[2].replace(/^(['"])(.*)\1$/, "$2");
    if (process.env[match[1]] === undefined) process.env[match[1]] = value;
  }
}

function list(name) {
  return (process.env[name] ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * One Gobhi run: send a prompt, watch tool calls, return the answer.
 * The agent key is read here, on the server, and nowhere else.
 *
 * `tools` are the platform tools this demo wants. GOBHI_TOOLS overrides them.
 * Pass an empty array for a plain chat run that ignores GOBHI_TOOLS.
 *
 * `decisions` lists every finished tool call with the arguments the agent sent
 * and the output Gobhi returned. Prefer it over the agent's text: those values
 * come from the decision model, not from the agent's summary.
 * Set `json: false` when the demo only needs `decisions`.
 */
export async function runTask({ prompt, tools, signal, json = true }) {
  const apiKey = process.env.GOBHI_API_KEY?.trim();
  const agent = process.env.GOBHI_AGENT?.trim();
  if (!apiKey || !agent) {
    throw new ConfigError(
      "Set GOBHI_API_KEY (gb_agent_…) and GOBHI_AGENT in .env.",
    );
  }

  const gobhi = createGobhi({
    apiKey,
    baseURL: process.env.GOBHI_BASE_URL?.trim() || undefined,
  });

  const envTools = list("GOBHI_TOOLS");
  const chosen =
    tools?.length === 0 ? [] : envTools.length > 0 ? envTools : (tools ?? []);
  const models = list("GOBHI_MODELS");
  const platform = {
    ...(models.length === 1 ? { model: models[0] } : {}),
    ...(models.length > 1 ? { models } : {}),
    ...(chosen.length > 0 ? { tools: chosen } : {}),
  };

  const debug = Boolean(process.env.GOBHI_DEBUG);
  const result = gobhi.chat({
    agent,
    endUserId: process.env.GOBHI_END_USER_ID?.trim() || "demo-user",
    message: prompt,
    platform: Object.keys(platform).length > 0 ? platform : undefined,
    signal,
  });

  // Older gobhi-sdk builds leave `text` unhandled when the stream fails.
  result.text.catch(() => {});

  const toolCalls = {};
  const started = new Map();
  const decisions = [];
  for await (const part of result.fullStream) {
    if (part.type === "tool-started") {
      toolCalls[part.tool] = (toolCalls[part.tool] ?? 0) + 1;
      started.set(part.idempotencyKey, part.arguments);
    }
    if (part.type === "tool-completed") {
      decisions.push({
        tool: part.tool,
        arguments: started.get(part.idempotencyKey) ?? {},
        output: part.output,
        error: part.error,
      });
    }
    if (debug && part.type.startsWith("tool-")) {
      const detail = part.arguments ?? part.output ?? part.error ?? "";
      console.log(part.type, part.tool, JSON.stringify(detail).slice(0, 300));
    }
  }
  const { text, chatId, runId } = await result;
  if (debug) console.log("agent text:", text.slice(0, 500));
  if (!json) return { data: null, text, decisions, toolCalls, chatId, runId };
  if (!text.trim()) {
    throw new ModelError(
      "The agent returned no answer. It may have run out of tool steps. Run it again.",
    );
  }
  return { data: parseJson(text), text, decisions, toolCalls, chatId, runId };
}

/** Pull a JSON value out of a model reply, with or without a code fence. */
export function parseJson(text) {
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
