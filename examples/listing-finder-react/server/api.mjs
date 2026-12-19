import { InputError, runTask } from "./gobhi.mjs";
import { abortOnClose, checkRate, fail, readJson, sendJson } from "./guard.mjs";
import { LISTINGS } from "./listings.mjs";

const TOOLS = ["gemini_decision_yes_or_no"];
const MIN_CHARS = 3;
const MAX_CHARS = 300;

function buildPrompt(query) {
  const lines = LISTINGS.map(
    (item) =>
      `[listing ${item.id}] ${item.title}. $${item.price}/month. ${item.details}`,
  ).join("\n");
  return `A renter is searching with this request:
"""
${query}
"""

For each of the ${LISTINGS.length} listings below, decide whether it matches every part of the request.

Use gemini_decision_yes_or_no once per listing. Run every call in a single gobhi_run_tool_script step with Promise.all so they finish together. Give each a short reason that names the deciding fact, such as the price or the pet rule.

Reply with only JSON, no markdown:
{"listings":[{"id":1,"match":true,"reason":"one short sentence"}]}

Listings:
${lines}`;
}

function normalize(data) {
  const list =
    data && typeof data === "object" && "listings" in data
      ? data.listings
      : data;
  const byId = new Map();
  if (Array.isArray(list)) {
    for (const item of list) {
      if (item && typeof item === "object") byId.set(Number(item.id), item);
    }
  }
  return LISTINGS.map((listing) => {
    const item = byId.get(listing.id);
    return {
      ...listing,
      answered: Boolean(item),
      match: item?.match === true,
      reason: typeof item?.reason === "string" ? item.reason : "",
    };
  });
}

async function run(req, res) {
  checkRate(req);
  const body = await readJson(req);
  const query = typeof body.query === "string" ? body.query.trim() : "";
  if (query.length < MIN_CHARS)
    throw new InputError("Describe what you are looking for.");
  if (query.length > MAX_CHARS) {
    throw new InputError(`Keep the search under ${MAX_CHARS} characters.`);
  }
  const out = await runTask({
    prompt: buildPrompt(query),
    tools: TOOLS,
    signal: abortOnClose(res),
  });
  sendJson(res, 200, {
    listings: normalize(out.data),
    toolCalls: out.toolCalls,
  });
}

/** Returns true when the request was an /api/* call. */
export async function handleApi(req, res) {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");
  if (!pathname.startsWith("/api/")) return false;
  try {
    if (pathname === "/api/listings" && req.method === "GET") {
      sendJson(res, 200, { listings: LISTINGS });
    } else if (pathname === "/api/run" && req.method === "POST") {
      await run(req, res);
    } else {
      sendJson(res, 404, { error: "Not found." });
    }
  } catch (error) {
    fail(res, error);
  }
  return true;
}
