import { useState } from "react";

const SAMPLE = `We are excited to announce that our team has been working hard on a new product that we think a lot of people might like. It has many features and is designed to help businesses be more productive in various ways. If you are interested, feel free to reach out sometime and we can maybe set something up.`;

const LABEL = {
  hook: "Hook",
  clarity: "Clarity",
  specificity: "Specificity",
  call_to_action: "Call to action",
};

const SNIPPET = `// server/api.mjs (Node). The key never reaches the browser.
const result = gobhi.chat({
  agent: process.env.GOBHI_AGENT,
  endUserId: "demo-user",
  message: buildPrompt(draft), // "score hook, clarity, specificity, CTA as JSON"
  platform: { tools: ["gemini_decision_score"] },
});
const { text } = await result;`;

function tone(score) {
  if (score === null) return "muted";
  if (score >= 7) return "ok";
  if (score >= 5) return "warn";
  return "bad";
}

export function App() {
  const [draft, setDraft] = useState(SAMPLE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [outcome, setOutcome] = useState(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "The run failed.");
      setOutcome(body);
    } catch (caught) {
      setOutcome(null);
      setError(caught instanceof Error ? caught.message : "The run failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <p className="eyebrow">Built with Gobhi · Vite + React</p>
      <h1>Draft scorer</h1>
      <p className="lead">
        Paste a post, email, or ad. Gobhi scores the hook, clarity, specificity,
        and call to action, then rewrites the weakest part.
      </p>

      <div className="panel">
        <label htmlFor="draft">Your draft</label>
        <textarea
          id="draft"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          spellCheck="false"
        />
        <div className="row">
          <button
            className="primary"
            onClick={run}
            disabled={busy || draft.trim().length === 0}
          >
            {busy ? "Scoring…" : "Score my draft"}
          </button>
          <button onClick={() => setDraft(SAMPLE)} disabled={busy}>
            Reset sample
          </button>
          <span className="muted">{draft.length} / 3000</span>
        </div>
        {error ? <p className="error">{error}</p> : null}
      </div>

      {outcome ? (
        <>
          <h2>
            Overall {outcome.overall === null ? "–" : `${outcome.overall} / 10`}
          </h2>
          <div className="grid two">
            {outcome.scores.map((row) => (
              <div className="panel" key={row.key}>
                <p>
                  <strong>{LABEL[row.key]}</strong>{" "}
                  <span className={tone(row.score)}>
                    {row.score === null ? "no score" : `${row.score} / 10`}
                  </span>
                  {outcome.weakest === row.key ? (
                    <span className="pill"> weakest</span>
                  ) : null}
                </p>
                <div className="meter" aria-hidden="true">
                  <span style={{ width: `${(row.score ?? 0) * 10}%` }} />
                </div>
                <p className="muted">{row.note}</p>
              </div>
            ))}
          </div>
          {outcome.rewrite ? (
            <div className="panel">
              <label>Suggested rewrite for the weakest part</label>
              <p>{outcome.rewrite}</p>
            </div>
          ) : null}
          <p className="trace">
            Gobhi tool calls:{" "}
            {Object.keys(outcome.toolCalls).length === 0
              ? "none (the agent answered directly)"
              : Object.entries(outcome.toolCalls)
                  .map(([tool, n]) => `${tool} ×${n}`)
                  .join(", ")}
          </p>
        </>
      ) : null}

      <section className="snippet">
        <h2>The whole integration</h2>
        <pre>{SNIPPET}</pre>
      </section>
    </main>
  );
}
