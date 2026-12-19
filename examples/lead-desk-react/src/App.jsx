import { useState } from "react";

const SAMPLE_ICP =
  "Field-service companies (plumbing, HVAC, roofing, landscaping) with 5 or more crews and an operations leader who owns scheduling.";

const SAMPLE_LEADS = `Dana Ortiz, COO, BrightPipe Plumbing, 85 employees, 14 crews, asked for pricing
Sam Lee, Intern, Campus Coffee, 6 employees, downloaded the ebook
Priya Nair, Ops Director, GreenLeaf Landscaping, 120 employees, 18 crews, struggling with double bookings
Tom Becker, Student, State University, writing a class paper
Marcus Hill, Owner, Hill HVAC, 22 employees, 5 crews, watched the demo video
Elena Petrova, VP Operations, Summit Roofing, 300 employees, 40 crews, requested a demo
Chris Doyle, Freelance designer, 1 person, wants a free account
Aisha Khan, Fleet Manager, CoolAir Services, 60 employees, 9 crews, attended the webinar
Jon Reyes, Recruiter, Talent Partners, asking about job openings
Mei Chen, General Manager, ClearView Windows, 45 employees, 8 crews, compared pricing pages`;

const SNIPPET = `// server/api.mjs (Node). The key never reaches the browser.
const result = gobhi.chat({
  agent: process.env.GOBHI_AGENT,
  endUserId: "demo-user",
  message: buildPrompt(icp, leads), // "fit score and route per lead as JSON"
  platform: { tools: ["gemini_decision_choose", "gemini_decision_score"] },
});
const { text } = await result;`;

const ROUTE_LABEL = {
  sales: "Send to sales",
  nurture: "Nurture",
  discard: "Discard",
};
const ROUTE_TONE = { sales: "ok", nurture: "warn", discard: "bad" };

function splitLeads(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function App() {
  const [icp, setIcp] = useState(SAMPLE_ICP);
  const [text, setText] = useState(SAMPLE_LEADS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [outcome, setOutcome] = useState(null);

  const count = splitLeads(text).length;

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const leads = splitLeads(text);
      const response = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ icp, leads: text }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "The run failed.");
      setOutcome({ leads, results: body.results, toolCalls: body.toolCalls });
    } catch (caught) {
      setOutcome(null);
      setError(caught instanceof Error ? caught.message : "The run failed.");
    } finally {
      setBusy(false);
    }
  }

  const counts = {};
  for (const row of outcome?.results ?? []) {
    if (row) counts[row.route] = (counts[row.route] ?? 0) + 1;
  }

  return (
    <main>
      <p className="eyebrow">Built with Gobhi · React</p>
      <h1>Lead desk</h1>
      <p className="lead">
        Describe your ideal customer and paste your leads. Gobhi scores each
        lead and routes it to sales, nurture, or the bin.
      </p>

      <div className="panel">
        <label htmlFor="icp">Ideal customer</label>
        <input
          id="icp"
          type="text"
          value={icp}
          maxLength={300}
          onChange={(event) => setIcp(event.target.value)}
        />
        <label htmlFor="leads" style={{ marginTop: 12, display: "block" }}>
          Leads (one per line)
        </label>
        <textarea
          id="leads"
          value={text}
          onChange={(event) => setText(event.target.value)}
          spellCheck="false"
        />
        <div className="row">
          <button
            className="primary"
            onClick={run}
            disabled={busy || count === 0 || !icp.trim()}
          >
            {busy
              ? "Qualifying…"
              : `Qualify ${count} lead${count === 1 ? "" : "s"}`}
          </button>
          <button
            onClick={() => {
              setIcp(SAMPLE_ICP);
              setText(SAMPLE_LEADS);
            }}
            disabled={busy}
          >
            Reset sample
          </button>
        </div>
        {error ? <p className="error">{error}</p> : null}
      </div>

      {outcome ? (
        <>
          <h2>Results</h2>
          <p className="muted">
            {Object.entries(counts)
              .map(([route, n]) => `${n} ${ROUTE_LABEL[route]}`)
              .join(" · ")}
          </p>
          <div className="panel table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Lead</th>
                  <th>Fit</th>
                  <th>Route</th>
                  <th>Why</th>
                </tr>
              </thead>
              <tbody>
                {outcome.leads.map((lead, index) => {
                  const row = outcome.results[index];
                  return (
                    <tr key={index}>
                      <td>{index + 1}</td>
                      <td>{lead}</td>
                      {row ? (
                        <>
                          <td>{row.fit === null ? "–" : `${row.fit} / 10`}</td>
                          <td className={ROUTE_TONE[row.route]}>
                            {ROUTE_LABEL[row.route]}
                          </td>
                          <td className="muted">{row.reason}</td>
                        </>
                      ) : (
                        <td colSpan={3} className="muted">
                          No answer for this lead.
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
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
