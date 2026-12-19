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

/** Parallel runs. Each run labels one ad with four decision calls. */
const CONCURRENCY = 5;

function callsFor(ad) {
  return Object.values(DIMENSIONS).map((dim) => ({
    state: ad.text,
    question: dim.question,
    options: dim.options,
  }));
}

function buildPrompt(ad) {
  return `Label one ad on ${Object.keys(DIMENSIONS).length} dimensions.

Call gemini_decision_choose ${Object.keys(DIMENSIONS).length} times, all in parallel in a single step, with exactly these arguments. Do not change them:
${callsFor(ad)
  .map((call) => JSON.stringify(call))
  .join("\n")}

When the calls return, reply with the word "done". Do not call any tool twice.`;
}

/** Which dimension a choose call answered, from its option names. */
function dimensionOf(args) {
  const keys = Object.keys(args?.options ?? {}).sort().join("|");
  return Object.keys(DIMENSIONS).find(
    (name) => Object.keys(DIMENSIONS[name].options).sort().join("|") === keys,
  );
}

/** Labels come only from decision tool outputs, never from the agent's text. */
function labelsFrom(decisions) {
  const labels = {};
  for (const decision of decisions) {
    const name = dimensionOf(decision.arguments);
    const choice = decision.output?.choice;
    if (!name || typeof choice !== "string") continue;
    if (!Object.hasOwn(DIMENSIONS[name].options, choice)) continue;
    const confidence = Number(decision.output?.probabilities?.[choice]);
    labels[name] = {
      value: choice,
      confidence: Number.isFinite(confidence) ? confidence : null,
    };
  }
  return labels;
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]).then(
        (value) => ({ status: "fulfilled", value }),
        (reason) => ({ status: "rejected", reason }),
      );
    }
  });
  await Promise.all(workers);
  return results;
}

async function run(req, res) {
  checkRate(req);
  const signal = abortOnClose(res);
  const outcomes = await mapLimit(ADS, CONCURRENCY, (ad) =>
    runTask({ prompt: buildPrompt(ad), tools: TOOLS, signal, json: false }),
  );
  if (outcomes.every((outcome) => outcome.status === "rejected")) {
    throw outcomes[0].reason;
  }

  const toolCalls = {};
  const dimensions = Object.keys(DIMENSIONS);
  const ads = ADS.map((ad, index) => {
    const outcome = outcomes[index];
    const labels = outcome.status === "fulfilled" ? labelsFrom(outcome.value.decisions) : {};
    if (outcome.status === "fulfilled") {
      for (const [tool, n] of Object.entries(outcome.value.toolCalls)) {
        toolCalls[tool] = (toolCalls[tool] ?? 0) + n;
      }
    }
    return {
      ...ad,
      labels,
      complete: dimensions.every((name) => labels[name]),
      ...(outcome.status === "rejected" ? { error: "This ad's run failed." } : {}),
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
  const labeled = ads.reduce((sum, ad) => sum + Object.keys(ad.labels).length, 0);

  sendJson(res, 200, {
    ads,
    counts,
    coverage: { labeled, total: ADS.length * dimensions.length },
    toolCalls,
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
