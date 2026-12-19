import { GobhiError } from "gobhi-sdk";
import { ConfigError, InputError, ModelError } from "./gobhi";

export class RateLimitError extends Error {}

const hits = new Map<string, number[]>();

/** A small in-memory limiter so a public demo cannot burn your credits. */
export function checkRate(request: Request) {
  const limit = Number(process.env.RATE_LIMIT_PER_MIN) || 12;
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= limit) {
    throw new RateLimitError("Too many runs. Wait a minute and try again.");
  }
  recent.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(ip, recent);
}

export async function readBody(
  request: Request,
): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    if (body && typeof body === "object" && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch {
    // fall through
  }
  throw new InputError("Send a JSON body.");
}

/** Split pasted text into items and enforce demo-sized limits. */
export function splitItems(
  raw: unknown,
  options: { max?: number; maxChars?: number; mode?: "blocks" | "lines" } = {},
): string[] {
  const { max = 20, maxChars = 4000, mode = "blocks" } = options;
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

/** Turn any thrown value into a safe JSON error response. */
export function fail(error: unknown): Response {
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
  } else if (error instanceof ModelError) {
    status = 502;
    message = error.message;
  } else if (error instanceof GobhiError) {
    status = 502;
    message = error.message;
  }
  return Response.json({ error: message }, { status });
}
