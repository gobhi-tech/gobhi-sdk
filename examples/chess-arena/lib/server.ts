import { createGobhi, GobhiError } from "gobhi-sdk";
import { GameInputError } from "./game";

export class ConfigError extends Error {}
export class RateLimitError extends Error {}

/** One client per request. The key never leaves the server. */
export function gobhiClient() {
  const apiKey = process.env.GOBHI_API_KEY?.trim();
  const agent = process.env.GOBHI_AGENT?.trim();
  if (!apiKey || !agent) {
    throw new ConfigError(
      "Set GOBHI_API_KEY (gb_agent_…) and GOBHI_AGENT in .env.local.",
    );
  }
  const baseURL = process.env.GOBHI_BASE_URL?.trim() || undefined;
  return { gobhi: createGobhi({ apiKey, baseURL }), agent };
}

const hits = new Map<string, number[]>();

/** A small in-memory limiter so a public demo cannot burn your credits. */
export function checkRate(request: Request) {
  const limit = Number(process.env.RATE_LIMIT_PER_MIN) || 60;
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= limit) {
    throw new RateLimitError("Too many moves. Wait a minute and try again.");
  }
  recent.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(ip, recent);
}

export function cleanEndUserId(value: unknown) {
  const text = typeof value === "string" ? value.trim() : "";
  return (
    text.slice(0, 100) ||
    process.env.GOBHI_END_USER_ID?.trim() ||
    "chess-player"
  );
}

/** A safe message and HTTP status for any thrown value. */
export function describeError(error: unknown) {
  let status = 500;
  let message = "Something went wrong. Try again.";
  if (error instanceof ConfigError) {
    message = error.message;
  } else if (error instanceof RateLimitError) {
    status = 429;
    message = error.message;
  } else if (error instanceof GobhiError) {
    status = 502;
    message = error.message;
  } else if (error instanceof GameInputError) {
    status = 400;
    message = error.message;
  }
  return { status, message };
}

/** Turn any thrown value into a safe JSON error response. */
export function fail(error: unknown): Response {
  const { status, message } = describeError(error);
  return Response.json({ error: message }, { status });
}
