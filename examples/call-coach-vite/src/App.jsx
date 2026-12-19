import { useEffect, useRef, useState } from "react";

const SNIPPET = `// server/api.mjs (Node). The key never reaches the browser.
const result = gobhi.chat({
  agent: process.env.GOBHI_AGENT,
  endUserId: "demo-user",
  message: buildPrompt(callSoFar), // "stage, objection, close score, next line as JSON"
  platform: { tools: ["gemini_decision_choose", "gemini_decision_score"] },
});
const { text } = await result;`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function App() {
  const [lines, setLines] = useState(null);
  const [shown, setShown] = useState(0);
  const [insights, setInsights] = useState([]);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(null);
  const controller = useRef(null);

  useEffect(() => {
    fetch("/api/call")
      .then((response) => response.json())
      .then((body) => setLines(body.lines))
      .catch(() => setError("Could not load the call."));
    return () => controller.current?.abort();
  }, []);

  async function play() {
    const abort = new AbortController();
    controller.current = abort;
    setShown(0);
    setInsights([]);
    setError(null);
    setPlaying(true);
    try {
      for (let turn = 1; turn <= lines.length; turn += 1) {
        setShown(turn);
        if (lines[turn - 1].speaker === "prospect") {
          const response = await fetch("/api/run", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ turn }),
            signal: abort.signal,
          });
          const body = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(body.error ?? "The run failed.");
          setInsights((current) => [...current, body]);
        } else {
          await sleep(900);
        }
        if (abort.signal.aborted) return;
      }
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "AbortError")
        return;
      setError(caught instanceof Error ? caught.message : "The run failed.");
    } finally {
      setPlaying(false);
    }
  }

  const latest = insights[insights.length - 1];

  return (
    <main>
      <p className="eyebrow">Built with Gobhi · Vite + React</p>
      <h1>Call coach</h1>
      <p className="lead">
        Play a sales call line by line. After every prospect turn, Gobhi reads
        the stage, the objection, the odds of closing, and what to say next.
      </p>

      <div className="row">
        <button className="primary" onClick={play} disabled={!lines || playing}>
          {playing ? "Playing…" : shown > 0 ? "Play again" : "Play the call"}
        </button>
        {playing ? (
          <button onClick={() => controller.current?.abort()}>Stop</button>
        ) : null}
      </div>
      {error ? <p className="error">{error}</p> : null}

      <div className="grid two">
        <div className="panel">
          <label>Transcript</label>
          {shown === 0 ? (
            <p className="muted">Press play to start the call.</p>
          ) : (
            lines.slice(0, shown).map((line, index) => (
              <p key={index}>
                <strong className={line.speaker === "rep" ? "" : "ok"}>
                  {line.speaker === "rep" ? "Rep" : "Prospect"}:
                </strong>{" "}
                {line.text}
              </p>
            ))
          )}
        </div>

        <div className="panel">
          <label>Coach</label>
          {latest ? (
            <>
              <p>
                <span className="pill">{latest.stage}</span>{" "}
                <span className="pill">objection: {latest.objection}</span>
              </p>
              <p>
                Close probability{" "}
                <strong>
                  {latest.closeProbability === null
                    ? "unknown"
                    : `${latest.closeProbability}%`}
                </strong>
              </p>
              <div className="meter" aria-hidden="true">
                <span style={{ width: `${latest.closeProbability ?? 0}%` }} />
              </div>
              <p>
                <strong>Say next:</strong> {latest.nextLine}
              </p>
              <p className="muted">{latest.reason}</p>
            </>
          ) : (
            <p className="muted">
              {playing
                ? "Reading the first prospect line…"
                : "Coaching appears after the first prospect line."}
            </p>
          )}
        </div>
      </div>

      {insights.length > 0 ? (
        <>
          <h2>Coach log</h2>
          <div className="panel table-wrap">
            <table>
              <thead>
                <tr>
                  <th>After line</th>
                  <th>Stage</th>
                  <th>Objection</th>
                  <th>Close</th>
                </tr>
              </thead>
              <tbody>
                {insights.map((item) => (
                  <tr key={item.turn}>
                    <td>{item.turn}</td>
                    <td>{item.stage}</td>
                    <td>{item.objection}</td>
                    <td>
                      {item.closeProbability === null
                        ? "–"
                        : `${item.closeProbability}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="trace">
            Gobhi tool calls:{" "}
            {Object.entries(
              insights.reduce((total, item) => {
                for (const [tool, n] of Object.entries(item.toolCalls)) {
                  total[tool] = (total[tool] ?? 0) + n;
                }
                return total;
              }, {}),
            )
              .map(([tool, n]) => `${tool} ×${n}`)
              .join(", ") || "none (the agent answered directly)"}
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
