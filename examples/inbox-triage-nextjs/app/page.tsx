import { Triage } from "@/components/triage";

const SNIPPET = `import { createGobhi } from "gobhi-sdk";

// Server only. The key never reaches the browser.
const gobhi = createGobhi({ apiKey: serverOnlyAgentKey });

const result = gobhi.chat({
  agent: process.env.GOBHI_AGENT!,
  endUserId: "demo-user",
  message: prompt, // emails + "bucket, urgent, priority as JSON"
  platform: {
    tools: ["gemini_decision_choose", "gemini_decision_yes_or_no", "gemini_decision_score"],
  },
});

const { text } = await result;`;

export default function Page() {
  return (
    <main>
      <p className="eyebrow">Built with Gobhi · Next.js</p>
      <h1>Inbox triage</h1>
      <p className="lead">
        Paste a batch of emails. Gobhi decides the bucket, whether it is urgent,
        and the priority for each one.
      </p>
      <Triage />
      <section className="snippet">
        <h2>The whole integration</h2>
        <pre>{SNIPPET}</pre>
      </section>
    </main>
  );
}
