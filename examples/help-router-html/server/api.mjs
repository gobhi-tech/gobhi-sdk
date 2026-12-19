import { ARTICLES } from "./articles.mjs";
import { InputError, runTask } from "./gobhi.mjs";
import { abortOnClose, checkRate, fail, readJson, sendJson } from "./guard.mjs";

const TOOLS = ["gemini_decision_choose"];
const MIN_CHARS = 3;
const MAX_CHARS = 300;

function buildPrompt(question) {
  const list = ARTICLES.map(
    (article) => `- "${article.id}": ${article.title}`,
  ).join("\n");
  return `You route help-center questions. Pick the one article that answers the customer's question, or "none" when no article fits. Never answer the question yourself.

Use gemini_decision_choose once, with these options:
${list}
- "none": no article answers this question

Reply with only JSON, no markdown:
{"article":"refund-policy","reason":"one short sentence"}

Customer question:
"""
${question}
"""`;
}

function normalize(data) {
  const root = data && typeof data === "object" ? data : {};
  const article = ARTICLES.find((item) => item.id === root.article) ?? null;
  return {
    // The article text comes from the server, never from the model.
    article,
    reason: typeof root.reason === "string" ? root.reason : "",
  };
}

async function run(req, res) {
  checkRate(req);
  const body = await readJson(req);
  const question =
    typeof body.question === "string" ? body.question.trim() : "";
  if (question.length < MIN_CHARS) throw new InputError("Type your question.");
  if (question.length > MAX_CHARS) {
    throw new InputError(`Keep the question under ${MAX_CHARS} characters.`);
  }
  const out = await runTask({
    prompt: buildPrompt(question),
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
    if (pathname === "/api/articles" && req.method === "GET") {
      sendJson(res, 200, {
        articles: ARTICLES.map(({ id, title }) => ({ id, title })),
      });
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
