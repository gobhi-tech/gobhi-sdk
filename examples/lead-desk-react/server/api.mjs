import { InputError, runTask } from "./gobhi.mjs";
import {
  abortOnClose,
  checkRate,
  fail,
  readJson,
  sendJson,
  splitItems,
} from "./guard.mjs";

const TOOLS = ["gemini_decision_choose", "gemini_decision_score"];
const ROUTES = ["sales", "nurture", "discard"];
const MAX_ICP = 300;

function buildPrompt(icp, leads) {
  const lines = leads
    .map((lead, index) => `[lead ${index + 1}] ${lead}`)
    .join("\n");
  return `You qualify inbound leads for this ideal customer:
"""
${icp}
"""

For each of the ${leads.length} leads below:
- gemini_decision_score: how well the lead fits the ideal customer, 0 to 10
- gemini_decision_choose: the route, one of "sales" (send to a rep now), "nurture" (not ready, keep warm), "discard" (not a fit)

Run every call in a single gobhi_run_tool_script step with Promise.all so they finish together. Give each lead a short reason that names the deciding fact.

Reply with only JSON, no markdown:
{"leads":[{"id":1,"fit":8,"route":"sales","reason":"one short sentence"}]}

Leads:
${lines}`;
}

function normalize(data, count) {
  const list =
    data && typeof data === "object" && "leads" in data ? data.leads : data;
  const byId = new Map();
  if (Array.isArray(list)) {
    for (const item of list) {
      if (item && typeof item === "object") byId.set(Number(item.id), item);
    }
  }
  return Array.from({ length: count }, (_, index) => {
    const item = byId.get(index + 1);
    if (!item) return null;
    const fit = Math.min(10, Math.max(0, Math.round(Number(item.fit))));
    return {
      fit: Number.isFinite(fit) ? fit : null,
      route: ROUTES.includes(item.route) ? item.route : "nurture",
      reason: typeof item.reason === "string" ? item.reason : "",
    };
  });
}

async function run(req, res) {
  checkRate(req);
  const body = await readJson(req);
  const icp = typeof body.icp === "string" ? body.icp.trim() : "";
  if (icp.length === 0) throw new InputError("Describe your ideal customer.");
  if (icp.length > MAX_ICP) {
    throw new InputError(
      `Keep the ideal customer under ${MAX_ICP} characters.`,
    );
  }
  const leads = splitItems(body.leads, {
    max: 20,
    maxChars: 300,
    mode: "lines",
  });
  const out = await runTask({
    prompt: buildPrompt(icp, leads),
    tools: TOOLS,
    signal: abortOnClose(res),
  });
  sendJson(res, 200, {
    results: normalize(out.data, leads.length),
    toolCalls: out.toolCalls,
  });
}

/** Returns true when the request was an /api/* call. */
export async function handleApi(req, res) {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");
  if (!pathname.startsWith("/api/")) return false;
  try {
    if (pathname === "/api/run" && req.method === "POST") {
      await run(req, res);
    } else {
      sendJson(res, 404, { error: "Not found." });
    }
  } catch (error) {
    fail(res, error);
  }
  return true;
}
