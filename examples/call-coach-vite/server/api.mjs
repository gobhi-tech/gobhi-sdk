import { CALL } from "./call.mjs";
import { InputError, runTask } from "./gobhi.mjs";
import { abortOnClose, checkRate, fail, readJson, sendJson } from "./guard.mjs";

const TOOLS = ["gemini_decision_choose", "gemini_decision_score"];
const STAGES = [
  "opening",
  "discovery",
  "pitch",
  "objection",
  "negotiation",
  "close",
];
const OBJECTIONS = [
  "none",
  "price",
  "timing",
  "authority",
  "competitor",
  "need",
];

function buildPrompt(lines) {
  const transcript = lines
    .map(
      (line) => `${line.speaker === "rep" ? "Rep" : "Prospect"}: ${line.text}`,
    )
    .join("\n");
  return `You are a live sales coach. Read the call so far and judge the moment after the prospect's last line.

Run all three decision calls concurrently in one gobhi_run_tool_script step with Promise.all, returning only the compact results:
- gemini_decision_choose: the call stage, one of ${STAGES.map((s) => `"${s}"`).join(", ")}
- gemini_decision_choose: the strongest objection raised so far, one of ${OBJECTIONS.map((o) => `"${o}"`).join(", ")}
- gemini_decision_score: how likely this deal closes, 0 to 10

Then write one sentence the rep could say next, and a short reason for your read.

Reply with only JSON, no markdown:
{"stage":"discovery","objection":"none","close_score":4,"next_line":"one sentence","reason":"one short sentence"}

Call so far:
${transcript}`;
}

function normalize(data) {
  const root = data && typeof data === "object" ? data : {};
  const score = Math.min(10, Math.max(0, Number(root.close_score)));
  return {
    stage: STAGES.includes(root.stage) ? root.stage : "discovery",
    objection: OBJECTIONS.includes(root.objection) ? root.objection : "none",
    closeProbability: Number.isFinite(score) ? Math.round(score * 10) : null,
    nextLine: typeof root.next_line === "string" ? root.next_line : "",
    reason: typeof root.reason === "string" ? root.reason : "",
  };
}

async function run(req, res) {
  checkRate(req);
  const body = await readJson(req);
  const turn = Number(body.turn);
  if (!Number.isInteger(turn) || turn < 1 || turn > CALL.length) {
    throw new InputError(`Send a turn from 1 to ${CALL.length}.`);
  }
  if (CALL[turn - 1].speaker !== "prospect") {
    throw new InputError("Coaching runs after a prospect line.");
  }
  const out = await runTask({
    prompt: buildPrompt(CALL.slice(0, turn)),
    tools: TOOLS,
    signal: abortOnClose(res),
  });
  sendJson(res, 200, {
    turn,
    ...normalize(out.data),
    toolCalls: out.toolCalls,
  });
}

/** Returns true when the request was an /api/* call. */
export async function handleApi(req, res) {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");
  if (!pathname.startsWith("/api/")) return false;
  try {
    if (pathname === "/api/call" && req.method === "GET") {
      sendJson(res, 200, { lines: CALL });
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
