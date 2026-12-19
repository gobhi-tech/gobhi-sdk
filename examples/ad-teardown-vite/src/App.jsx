import { useEffect, useState } from "react";

const SNIPPET = `// server/api.mjs (Node). One turn for all 10 ads; the agent batches via gobhi_run_tool_script.
const result = gobhi.chat({
  agent: process.env.GOBHI_AGENT,
  endUserId: "demo-user",
  message: buildPrompt(ads), // "label every ad on hook, offer, CTA, stage"
  platform: { tools: ["gemini_decision_choose"] },
});

// Labels come from the decision tool results, not from the agent's reply.
for await (const part of result.fullStream) {
  if (part.type === "tool-completed") labels.push(part.output.choice);
}`;

const DIMENSIONS = [
  ["hook", "Hook"],
  ["offer", "Offer"],
  ["cta", "Call to action"],
  ["stage", "Funnel stage"],
];

const pretty = (value) => value.replaceAll("_", " ");

export function App() {
  const [ads, setAds] = useState(null);
  const [outcome, setOutcome] = useState(null);
  const [filter, setFilter] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetch("/api/ads")
      .then((response) => response.json())
      .then((body) => setAds(body.ads))
      .catch(() => setError("Could not load the swipe file."));
  }, []);

  async function run() {
    setBusy(true);
    setError(null);
    setFilter(null);
    try {
      const response = await fetch("/api/run", { method: "POST" });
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

  const rows = outcome?.ads ?? ads ?? [];
  const visible = filter
    ? rows.filter((row) => row.labels?.[filter.name]?.value === filter.value)
    : rows;

  return (
    <main>
      <p className="eyebrow">Built with Gobhi · Vite + React</p>
      <h1>Ad teardown</h1>
      <p className="lead">
        A swipe file of ten ads. Gobhi labels each one by hook, offer, call to
        action, and funnel stage, then you filter by what works.
      </p>

      <div className="row">
        <button className="primary" onClick={run} disabled={busy || !ads}>
          {busy
            ? "Tearing down…"
            : outcome
              ? "Run again"
              : "Tear down the swipe file"}
        </button>
      </div>
      {error ? <p className="error">{error}</p> : null}

      {outcome ? (
        <p
          className={
            outcome.coverage.labeled === outcome.coverage.total ? "ok" : "warn"
          }
        >
          {outcome.coverage.labeled} of {outcome.coverage.total} labels came
          from Gobhi decision tools.
          {outcome.coverage.labeled < outcome.coverage.total
            ? " Ads with missing labels are marked below. Run again to fill them."
            : ""}
        </p>
      ) : null}

      {outcome ? (
        <div className="grid two">
          {DIMENSIONS.map(([name, title]) => {
            const entries = Object.entries(outcome.counts[name] ?? {}).sort(
              (a, b) => b[1] - a[1],
            );
            return (
              <div className="panel" key={name}>
                <label>{title}</label>
                {entries.map(([value, count]) => (
                  <div key={value}>
                    <button
                      onClick={() =>
                        setFilter(
                          filter?.name === name && filter.value === value
                            ? null
                            : { name, value },
                        )
                      }
                      className={
                        filter?.name === name && filter.value === value
                          ? "primary"
                          : ""
                      }
                    >
                      {pretty(value)} · {count}
                    </button>
                    <div className="meter" aria-hidden="true">
                      <span
                        style={{ width: `${(count / rows.length) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ) : null}

      <h2>
        {filter
          ? `${visible.length} ads where ${filter.name} is ${pretty(filter.value)}`
          : "Swipe file"}
      </h2>
      {ads === null && !error ? <p className="muted">Loading…</p> : null}
      <div className="grid two">
        {visible.map((ad) => (
          <div className="panel" key={ad.id}>
            <p>
              <strong>{ad.brand}</strong>
            </p>
            <p>{ad.text}</p>
            {outcome ? (
              <p>
                {DIMENSIONS.map(([name, title]) => {
                  const label = ad.labels[name];
                  return label ? (
                    <span
                      className="pill"
                      key={name}
                      title={
                        label.confidence === null
                          ? title
                          : `${title}: ${Math.round(label.confidence * 100)}% confident`
                      }
                    >
                      {pretty(label.value)}
                    </span>
                  ) : (
                    <span className="pill muted" key={name}>
                      {title.toLowerCase()}: no label
                    </span>
                  );
                })}
              </p>
            ) : null}
            {ad.error ? <p className="error">{ad.error}</p> : null}
          </div>
        ))}
      </div>

      {outcome ? (
        <p className="trace">
          Gobhi tool calls:{" "}
          {Object.keys(outcome.toolCalls).length === 0
            ? "none (the agent answered directly)"
            : Object.entries(outcome.toolCalls)
                .map(([tool, n]) => `${tool} ×${n}`)
                .join(", ")}
        </p>
      ) : null}

      <section className="snippet">
        <h2>The whole integration</h2>
        <pre>{SNIPPET}</pre>
      </section>
    </main>
  );
}
