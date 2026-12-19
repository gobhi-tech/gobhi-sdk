import { runTask } from "@/lib/gobhi";
import { checkRate, fail, readBody, splitItems } from "@/lib/guard";

export const maxDuration = 300;

const DECISION_TOOLS = ["gemini_decision_yes_or_no"];

/** Below this confidence the fast decision goes to a chat-model review. */
const CONFIDENCE_CUTOFF = 0.95;

type Row = {
  id: number;
  /** Fraud probability from the decision tool, or null if it gave none. */
  probability: number | null;
  /** How sure the decision was: the larger of p and 1 - p. */
  confidence: number | null;
  route: "decision" | "review";
  fraud: boolean;
  reason: string;
};

function numbered(items: string[], ids?: number[]) {
  return items
    .map((item, index) => `[${ids ? ids[index] : index + 1}]\n${item}`)
    .join("\n\n");
}

function decisionPrompt(messages: string[]) {
  return `You are a fraud desk. There are ${messages.length} messages below, each with an id in square brackets.

For every message ask: "Is this message fraud, phishing, or a scam?" Use the gemini_decision_yes_or_no tool for each message, passing the message as the state. Make the calls for all messages in parallel in a single step. If that is not possible, write one short script with gobhi_run_tool_script and Promise.all.

Reply with only JSON, no markdown. fraud_probability is the probability the tool returned (0 to 1):
{"results":[{"id":1,"fraud_probability":0.97,"reason":"one short sentence"}]}

Messages:
${numbered(messages)}`;
}

function reviewPrompt(messages: string[], ids: number[]) {
  return `A fast classifier was not sure about the messages below. Review each one carefully using your own judgment. Do not call any tools.

Decide whether each message is fraud, phishing, or a scam. Reply with only JSON, no markdown:
{"reviews":[{"id":3,"fraud":true,"reason":"one short sentence"}]}

Messages:
${numbered(messages, ids)}`;
}

function listOf(data: unknown, key: string): Record<string, unknown>[] {
  const value =
    data && typeof data === "object" && key in data
      ? (data as Record<string, unknown>)[key]
      : data;
  return Array.isArray(value)
    ? value.filter(
        (item): item is Record<string, unknown> =>
          !!item && typeof item === "object",
      )
    : [];
}

export async function POST(request: Request) {
  try {
    checkRate(request);
    const body = await readBody(request);
    const messages = splitItems(body.messages, { max: 20 });

    const first = await runTask({
      prompt: decisionPrompt(messages),
      tools: DECISION_TOOLS,
      signal: request.signal,
    });

    const decided = new Map<number, { probability: number; reason: string }>();
    for (const item of listOf(first.data, "results")) {
      const id = Number(item.id);
      const probability = Number(item.fraud_probability);
      if (!Number.isInteger(id) || !Number.isFinite(probability)) continue;
      decided.set(id, {
        probability: Math.min(1, Math.max(0, probability)),
        reason: typeof item.reason === "string" ? item.reason : "",
      });
    }

    const rows: Row[] = messages.map((_, index) => {
      const id = index + 1;
      const hit = decided.get(id);
      if (!hit) {
        return {
          id,
          probability: null,
          confidence: null,
          route: "review",
          fraud: false,
          reason: "",
        };
      }
      const confidence = Math.max(hit.probability, 1 - hit.probability);
      return {
        id,
        probability: hit.probability,
        confidence,
        route: confidence >= CONFIDENCE_CUTOFF ? "decision" : "review",
        fraud: hit.probability >= 0.5,
        reason: hit.reason,
      };
    });

    const toolCalls = { ...first.toolCalls };
    let reviewError: string | null = null;
    const uncertain = rows.filter((row) => row.route === "review");
    if (uncertain.length > 0) {
      try {
        const ids = uncertain.map((row) => row.id);
        const second = await runTask({
          prompt: reviewPrompt(
            ids.map((id) => messages[id - 1]),
            ids,
          ),
          tools: [],
          signal: request.signal,
        });
        for (const [tool, n] of Object.entries(second.toolCalls)) {
          toolCalls[tool] = (toolCalls[tool] ?? 0) + n;
        }
        for (const review of listOf(second.data, "reviews")) {
          const row = rows.find((item) => item.id === Number(review.id));
          if (!row || row.route !== "review") continue;
          row.fraud = review.fraud === true;
          if (typeof review.reason === "string") row.reason = review.reason;
        }
      } catch (error) {
        reviewError =
          error instanceof Error ? error.message : "The review step failed.";
      }
    }

    return Response.json({
      results: rows,
      cutoff: CONFIDENCE_CUTOFF,
      toolCalls,
      reviewError,
    });
  } catch (error) {
    return fail(error);
  }
}
