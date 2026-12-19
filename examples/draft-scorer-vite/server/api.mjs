import { InputError, runTask } from "./gobhi.mjs";
import { abortOnClose, checkRate, fail, readJson, sendJson } from "./guard.mjs";

const TOOLS = ["gemini_decision_score"];
const CRITERIA = ["hook", "clarity", "specificity", "call_to_action"];
const MIN_CHARS = 20;
const MAX_CHARS = 3000;

function buildPrompt(draft) {
  return `You are scoring a draft (a post, email, or ad). Score it from 0 to 10 on each criterion:
- hook: does the first line make someone keep reading?
- clarity: is it easy to follow on one read?
- specificity: does it use concrete details, numbers, or names instead of vague claims?
- call_to_action: is the next step obvious and easy?

Use gemini_decision_score once per criterion and run all four calls concurrently in one gobhi_run_tool_script step with Promise.all, returning only the compact scores.

Then rewrite only the weakest criterion: give one improved sentence the author can paste in.

Reply with only JSON, no markdown:
{"scores":{"hook":{"score":6,"note":"one short sentence"},"clarity":{"score":8,"note":"..."},"specificity":{"score":4,"note":"..."},"call_to_action":{"score":7,"note":"..."}},"weakest":"specificity","rewrite":"one improved sentence"}

Draft:
"""
${draft}
"""`;
}

function normalize(data) {
  const root = data && typeof data === "object" ? data : {};
  const scores =
    root.scores && typeof root.scores === "object" ? root.scores : {};
  const rows = CRITERIA.map((key) => {
    const item =
      scores[key] && typeof scores[key] === "object" ? scores[key] : {};
    const score = Math.min(10, Math.max(0, Math.round(Number(item.score))));
    return {
      key,
      score: Number.isFinite(score) ? score : null,
      note: typeof item.note === "string" ? item.note : "",
    };
  });
  const scored = rows.filter((row) => row.score !== null);
  const overall = scored.length
    ? Math.round(
        (scored.reduce((sum, row) => sum + row.score, 0) / scored.length) * 10,
      ) / 10
    : null;
  const weakest = CRITERIA.includes(root.weakest)
    ? root.weakest
    : (scored.sort((a, b) => a.score - b.score)[0]?.key ?? null);
  return {
    scores: rows,
    overall,
    weakest,
    rewrite: typeof root.rewrite === "string" ? root.rewrite : "",
  };
}

async function run(req, res) {
  checkRate(req);
  const body = await readJson(req);
  const draft = typeof body.draft === "string" ? body.draft.trim() : "";
  if (draft.length < MIN_CHARS) {
    throw new InputError(`Paste a draft of at least ${MIN_CHARS} characters.`);
  }
  if (draft.length > MAX_CHARS) {
    throw new InputError(`Keep the draft under ${MAX_CHARS} characters.`);
  }
  const out = await runTask({
    prompt: buildPrompt(draft),
    tools: TOOLS,
    signal: abortOnClose(res),
  });
  sendJson(res, 200, { ...normalize(out.data), toolCalls: out.toolCalls });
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
