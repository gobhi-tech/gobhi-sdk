import { GobhiError } from "gobhi-sdk";
import { ConfigError, InputError, ModelError } from "./gobhi.mjs";

export class RateLimitError extends Error {}

const hits = new Map();

/** A small in-memory limiter so a public demo cannot burn your credits. */
export function checkRate(req) {
  const limit = Number(process.env.RATE_LIMIT_PER_MIN) || 12;
  const ip =
    String(req.headers["x-forwarded-for"] ?? "")
      .split(",")[0]
      ?.trim() ||
    req.socket.remoteAddress ||
    "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= limit) {
    throw new RateLimitError("Too many runs. Wait a minute and try again.");
  }
  recent.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(ip, recent);
}

/** Read a JSON object body, capped at 1 MB. */
export async function readJson(req, maxBytes = 1_000_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new InputError("The request is too large.");
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {
    // fall through
  }
  throw new InputError("Send a JSON body.");
}

/** Split pasted text into items and enforce demo-sized limits. */
export function splitItems(
  raw,
  { max = 20, maxChars = 4000, mode = "blocks" } = {},
) {
  if (typeof raw !== "string") throw new InputError("Send the items as text.");
  const items = raw
    .split(mode === "lines" ? /\r?\n/ : /\n\s*---\s*\n/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (items.length === 0) throw new InputError("Add at least one item.");
  if (items.length > max) {
    throw new InputError(`Send at most ${max} items per run.`);
  }
  if (items.some((item) => item.length > maxChars)) {
    throw new InputError(`Keep each item under ${maxChars} characters.`);
  }
  return items;
}

/** An AbortSignal that fires when the visitor closes the connection. */
export function abortOnClose(res) {
  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) controller.abort();
  });
  return controller.signal;
}

export function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

/** Turn any thrown value into a safe JSON error response. */
export function fail(res, error) {
  let status = 500;
  let message = "Something went wrong. Try again.";
  if (error instanceof InputError) {
    status = 400;
    message = error.message;
  } else if (error instanceof RateLimitError) {
    status = 429;
    message = error.message;
  } else if (error instanceof ConfigError) {
    message = error.message;
  } else if (error instanceof ModelError || error instanceof GobhiError) {
    status = 502;
    message = error.message;
  }
  if (!res.headersSent) sendJson(res, status, { error: message });
}
