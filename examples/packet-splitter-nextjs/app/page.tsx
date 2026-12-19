import { Splitter } from "@/components/splitter";

const SNIPPET = `// 1. Extract text on your server (PDF, .txt, or .md).
const { text } = await extractText(pdf, { mergePages: false });

// 2. Send plain text to Gobhi. Decision tools label each page.
const result = gobhi.chat({
  agent: process.env.GOBHI_AGENT!,
  endUserId: "demo-user",
  message: buildPrompt(text), // "type + starts_new_document per page, as JSON"
  platform: {
    tools: ["gemini_decision_choose", "gemini_decision_yes_or_no"],
  },
});

// 3. Group pages into documents in your own code.
const { text: answer } = await result;`;

export default function Page() {
  return (
    <main>
      <p className="eyebrow">Built with Gobhi · Next.js</p>
      <h1>Packet splitter</h1>
      <p className="lead">
        Upload a stack of pages. Gobhi labels each page and finds where one
        document ends and the next begins.
      </p>
      <Splitter />
      <section className="snippet">
        <h2>The whole integration</h2>
        <pre>{SNIPPET}</pre>
      </section>
    </main>
  );
}
