import { ADS } from "./ads.mjs";
import { runTask } from "./gobhi.mjs";
import { abortOnClose, checkRate, fail, sendJson } from "./guard.mjs";

const TOOLS = ["gemini_decision_choose"];

/** Each dimension is one gemini_decision_choose call: a question and a map of option -> meaning. */
const DIMENSIONS = {
  hook: {
    question: "How does this ad open? Pick the hook type.",
    options: {
      question: "Opens with a question to the reader",
      bold_claim: "Opens with a strong claim or promise",
      story: "Opens with a personal or brand story",
      social_proof: "Opens with ratings, reviews, or customer counts",
      number: "Opens with a specific number or statistic",
      curiosity: "Opens with a teaser that makes you want to learn more",
      other: "None of the above",
    },
  },
  offer: {
    question: "What does the ad offer the reader?",
    options: {
      discount: "A price cut or sale",
      free_trial: "A free trial or a free period",
      guarantee: "A money-back or results guarantee",
      bundle: "A bundle or multi-buy deal",
      free_resource: "A free guide, download, or tool",
      demo: "A demo or a call",
      none: "No clear offer",
    },
  },
  cta: {
    question: "What action does the ad ask for?",
    options: {
      shop_now: "Buy or shop now",
      learn_more: "Read, watch, or learn more",
      sign_up: "Sign up or start",
      book_demo: "Book a demo",
      apply: "Apply or enroll",
      none: "No clear call to action",
    },
  },
  stage: {
    question: "Which funnel stage is this ad aimed at?",
    options: {
      awareness: "The reader does not know the product yet",
      consideration: "The reader is comparing options",
      conversion: "The reader is ready to buy now",
    },
  },
};

function buildPrompt() {
  const ads = ADS.map((ad) => `[ad ${ad.id}] ${ad.brand}: ${ad.text}`).join(
    "\n",
  );
  const dimensions = Object.entries(DIMENSIONS)
    .map(
      ([name, dim]) =>
        `- ${name}: question=${JSON.stringify(dim.question)}, options=${JSON.stringify(dim.options)}`,
    )
    .join("\n");
  return `Tear down this swipe file of ${ADS.length} ads by labeling every ad on all ${Object.keys(DIMENSIONS).length} dimensions with gemini_decision_choose.

For each ad and each dimension, pass the ad's text as state and use the dimension's options map:
${dimensions}

Ads:
${ads}

Reply briefly once all ${ADS.length * Object.keys(DIMENSIONS).length} decisions have run.`;
}

/** Which dimension a choose call answered, from its option names (or question). */
function dimensionOf(args) {
  const keys = Object.keys(args?.options ?? {})
    .sort()
    .join("|");
  const exact = Object.keys(DIMENSIONS).find(
    (name) => Object.keys(DIMENSIONS[name].options).sort().join("|") === keys,
  );
  if (exact) return exact;
  const q = String(args?.question ?? "").toLowerCase();
  if (q.includes("hook") || q.includes("open")) return "hook";
  if (q.includes("offer")) return "offer";
  if (q.includes("action") || q.includes("cta")) return "cta";
  if (q.includes("stage") || q.includes("funnel")) return "stage";
  return undefined;
}

/** Which ad a choose call was about, from the state passed to the tool. */
function adOf(state) {
  if (state && typeof state === "object" && !Array.isArray(state)) {
    const byId = ADS.find((ad) => ad.id === Number(state.id));
    if (byId) return byId;
    state = JSON.stringify(state);
  }
  const text = String(state ?? "").trim();
  if (!text) return undefined;
  return (
    ADS.find((ad) => text === ad.text || text.includes(ad.text)) ??
    ADS.find((ad) => text.length >= 24 && ad.text.includes(text)) ??
    ADS.find((ad) => new RegExp(`\\bad\\s*#?${ad.id}\\b`, "i").test(text))
  );
}

/** Labels come only from decision tool outputs, never from the agent's text. */
function labelsByAd(decisions) {
  const byAd = new Map(ADS.map((ad) => [ad.id, {}]));
  for (const decision of decisions) {
    const ad = adOf(decision.arguments?.state);
    const name = dimensionOf(decision.arguments);
    const choice = decision.output?.choice;
    if (!ad || !name || typeof choice !== "string") continue;
    if (!Object.hasOwn(DIMENSIONS[name].options, choice)) continue;
    const confidence = Number(decision.output?.probabilities?.[choice]);
    byAd.get(ad.id)[name] = {
      value: choice,
      confidence: Number.isFinite(confidence) ? confidence : null,
    };
  }
  return byAd;
}

async function run(req, res) {
  checkRate(req);
  const out = await runTask({
    prompt: buildPrompt(),
    tools: TOOLS,
    signal: abortOnClose(res),
    json: false,
  });

  const byAd = labelsByAd(out.decisions);
  const dimensions = Object.keys(DIMENSIONS);
  const ads = ADS.map((ad) => {
    const labels = byAd.get(ad.id) ?? {};
    return {
      ...ad,
      labels,
      complete: dimensions.every((name) => labels[name]),
    };
  });

  const counts = {};
  for (const name of dimensions) {
    counts[name] = {};
    for (const ad of ads) {
      const value = ad.labels[name]?.value;
      if (value) counts[name][value] = (counts[name][value] ?? 0) + 1;
    }
  }
  const labeled = ads.reduce(
    (sum, ad) => sum + Object.keys(ad.labels).length,
    0,
  );

  sendJson(res, 200, {
    ads,
    counts,
    coverage: { labeled, total: ADS.length * dimensions.length },
    toolCalls: out.toolCalls,
  });
}

/** Returns true when the request was an /api/* call. */
export async function handleApi(req, res) {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");
  if (!pathname.startsWith("/api/")) return false;
  try {
    if (pathname === "/api/ads" && req.method === "GET") {
      sendJson(res, 200, { ads: ADS });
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
