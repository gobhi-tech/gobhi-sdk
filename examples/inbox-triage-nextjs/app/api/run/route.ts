import { runTask } from "@/lib/gobhi";
import { checkRate, fail, readBody, splitItems } from "@/lib/guard";

export const maxDuration = 300;

const TOOLS = [
  "gemini_decision_choose",
  "gemini_decision_yes_or_no",
  "gemini_decision_score",
];

const BUCKETS = [
  "action",
  "waiting",
  "fyi",
  "newsletter",
  "receipt",
  "spam",
] as const;

type Row = {
  id: number;
  bucket: (typeof BUCKETS)[number];
  urgent: boolean;
  priority: number;
  reason: string;
} | null;

function buildPrompt(emails: string[]) {
  const numbered = emails
    .map((email, index) => `[${index + 1}]\n${email}`)
    .join("\n\n");
  return `You triage an inbox. There are ${emails.length} emails below, each with an id in square brackets.

For every email decide:
- bucket: one of ${BUCKETS.map((b) => `"${b}"`).join(", ")}
- urgent: true if it needs a reply today, otherwise false
- priority: an integer from 1 (lowest) to 5 (highest)

Use the decision tools for these calls: gemini_decision_choose for the bucket, gemini_decision_yes_or_no for urgent, and gemini_decision_score for priority (5 levels, lowest first). Make the calls for all emails in parallel in a single step. If that is not possible, write one short script with gobhi_run_tool_script and Promise.all. Do not spend one step per email.

Reply with only JSON, no markdown:
{"results":[{"id":1,"bucket":"action","urgent":true,"priority":4,"reason":"one short sentence"}]}

Emails:
${numbered}`;
}

function normalize(data: unknown, count: number): Row[] {
  const results =
    data && typeof data === "object" && "results" in data
      ? (data as { results: unknown }).results
      : data;
  const byId = new Map<number, Row>();
  if (Array.isArray(results)) {
    for (const item of results) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      const id = Number(row.id);
      const bucket = BUCKETS.find((b) => b === row.bucket);
      if (!Number.isInteger(id) || !bucket) continue;
      byId.set(id, {
        id,
        bucket,
        urgent: row.urgent === true,
        priority: Math.min(5, Math.max(1, Math.round(Number(row.priority)) || 1)),
        reason: typeof row.reason === "string" ? row.reason : "",
      });
    }
  }
  return Array.from({ length: count }, (_, index) => byId.get(index + 1) ?? null);
}

export async function POST(request: Request) {
  try {
    checkRate(request);
    const body = await readBody(request);
    const emails = splitItems(body.emails, { max: 20 });
    const out = await runTask({
      prompt: buildPrompt(emails),
      tools: TOOLS,
      signal: request.signal,
    });
    return Response.json({
      results: normalize(out.data, emails.length),
      toolCalls: out.toolCalls,
    });
  } catch (error) {
    return fail(error);
  }
}
