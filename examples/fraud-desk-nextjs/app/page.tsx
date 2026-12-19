import { Desk } from "@/components/desk";

const SNIPPET = `// Pass 1: a fast decision tool scores every message.
const first = await runTask({
  prompt: decisionPrompt(messages),
  tools: ["gemini_decision_yes_or_no"],
});

// Pass 2: only unsure messages (confidence < 95%) go to a chat model.
const uncertain = rows.filter((row) => row.confidence < 0.95);
const second = await runTask({
  prompt: reviewPrompt(uncertain),
  tools: [],
});

// runTask wraps gobhi.chat(). The agent key is read on the server only.`;

export default function Page() {
  return (
    <main>
      <p className="eyebrow">Built with Gobhi · Next.js</p>
      <h1>Fraud desk</h1>
      <p className="lead">
        A fast decision tool scores every message. Anything it is not sure
        about goes to a chat model for a second look.
      </p>
      <Desk />
      <section className="snippet">
        <h2>The routing pattern</h2>
        <pre>{SNIPPET}</pre>
      </section>
    </main>
  );
}
