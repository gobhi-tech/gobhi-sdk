import { InputError, runTask } from "./gobhi.mjs";
import {
  abortOnClose,
  checkRate,
  fail,
  readJson,
  sendJson,
  splitItems,
} from "./guard.mjs";

const TOOLS = ["gemini_decision_choose"];
const MIN_PAGES = 2;
const MAX_PAGES = 12;

/** Each line is `url | title | what the page covers`. */
function parsePages(raw) {
  const lines = splitItems(raw, {
    max: MAX_PAGES,
    maxChars: 300,
    mode: "lines",
  });
  if (lines.length < MIN_PAGES) {
    throw new InputError(`Add at least ${MIN_PAGES} pages.`);
  }
  return lines.map((line, index) => {
    const [url, title, summary = ""] = line
      .split("|")
      .map((part) => part.trim());
    if (!url || !title) {
      throw new InputError(`Line ${index + 1} needs "url | title | summary".`);
    }
    return { url, title, summary };
  });
}

function buildPrompt(pages) {
  const lines = pages
    .map(
      (page, index) =>
        `[page ${index + 1}] ${page.url} | ${page.title} | ${page.summary}`,
    )
    .join("\n");
  return `You plan internal links for a site with ${pages.length} pages.

For every page, pick the single best other page it should link to, and write natural anchor text of two to five words.

Use gemini_decision_choose once per page, with the other pages as the options. Run every call in a single gobhi_run_tool_script step with Promise.all so they finish together. A page must never link to itself.

Reply with only JSON, no markdown:
{"links":[{"from":1,"to":4,"anchor":"internal linking guide","reason":"one short sentence"}]}

Pages:
${lines}`;
}

function normalize(data, pages) {
  const list =
    data && typeof data === "object" && "links" in data ? data.links : data;
  const byFrom = new Map();
  if (Array.isArray(list)) {
    for (const item of list) {
      if (item && typeof item === "object") byFrom.set(Number(item.from), item);
    }
  }
  return pages.map((_, index) => {
    const item = byFrom.get(index + 1);
    const to = Number(item?.to);
    const anchor = typeof item?.anchor === "string" ? item.anchor.trim() : "";
    if (
      !item ||
      !Number.isInteger(to) ||
      to < 1 ||
      to > pages.length ||
      to === index + 1 ||
      !anchor
    ) {
      return null;
    }
    return {
      toUrl: pages[to - 1].url,
      toTitle: pages[to - 1].title,
      anchor,
      reason: typeof item.reason === "string" ? item.reason : "",
    };
  });
}

async function run(req, res) {
  checkRate(req);
  const body = await readJson(req);
  const pages = parsePages(body.pages);
  const out = await runTask({
    prompt: buildPrompt(pages),
    tools: TOOLS,
    signal: abortOnClose(res),
  });
  sendJson(res, 200, {
    pages: pages.map(({ url, title }) => ({ url, title })),
    links: normalize(out.data, pages),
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
