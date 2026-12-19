import { useEffect, useState } from "react";

const SAMPLE = "2 bedrooms near the park, under $2,000, dogs allowed";

const SNIPPET = `// server/api.mjs (Node). The key never reaches the browser.
const result = gobhi.chat({
  agent: process.env.GOBHI_AGENT,
  endUserId: "demo-user",
  message: buildPrompt(query, listings), // "does each listing match? JSON"
  platform: { tools: ["gemini_decision_yes_or_no"] },
});
const { text } = await result;`;

const money = (value) => `$${value.toLocaleString("en-US")}`;

export function App() {
  const [query, setQuery] = useState(SAMPLE);
  const [listings, setListings] = useState(null);
  const [outcome, setOutcome] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetch("/api/listings")
      .then((response) => response.json())
      .then((body) => setListings(body.listings))
      .catch(() => setError("Could not load the listings."));
  }, []);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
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

  const rows = outcome?.listings ?? listings ?? [];
  const matches = outcome ? rows.filter((row) => row.match) : [];
  const others = outcome ? rows.filter((row) => !row.match) : rows;

  return (
    <main>
      <p className="eyebrow">Built with Gobhi · React</p>
      <h1>Listing finder</h1>
      <p className="lead">
        Search sixteen rentals in plain language. Gobhi checks every listing
        against your whole request and says why it fits or not.
      </p>

      <div className="panel">
        <label htmlFor="query">What are you looking for?</label>
        <input
          id="query"
          type="text"
          value={query}
          maxLength={300}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !busy && query.trim()) run();
          }}
        />
        <div className="row">
          <button
            className="primary"
            onClick={run}
            disabled={busy || !query.trim()}
          >
            {busy ? "Checking 16 listings…" : "Find matches"}
          </button>
          <button onClick={() => setQuery(SAMPLE)} disabled={busy}>
            Reset sample
          </button>
        </div>
        {error ? <p className="error">{error}</p> : null}
      </div>

      {outcome ? (
        <h2>
          {matches.length} match{matches.length === 1 ? "" : "es"}
        </h2>
      ) : (
        <h2>All listings</h2>
      )}
      {listings === null && !error ? <p className="muted">Loading…</p> : null}
      {outcome && matches.length === 0 ? (
        <p className="muted">
          Nothing fits every part of that request. Loosen it and try again.
        </p>
      ) : null}
      <div className="grid two">
        {matches.map((row) => (
          <Card key={row.id} row={row} good />
        ))}
      </div>

      {outcome && others.length > 0 ? <h2>Not a match</h2> : null}
      <div className="grid two">
        {others.map((row) => (
          <Card key={row.id} row={row} dim={Boolean(outcome)} />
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

function Card({ row, good, dim }) {
  return (
    <div className="panel" style={dim ? { opacity: 0.7 } : undefined}>
      <p>
        <strong>{row.title}</strong>{" "}
        <span className="muted">{money(row.price)}/mo</span>
      </p>
      <p className="muted">{row.details}</p>
      {row.reason ? (
        <p className={good ? "ok" : "muted"}>{row.reason}</p>
      ) : row.answered === false && dim ? (
        <p className="muted">No answer for this listing.</p>
      ) : null}
    </div>
  );
}
