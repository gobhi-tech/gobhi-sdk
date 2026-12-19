"use client";

import { useState } from "react";
import { SAMPLE_MESSAGES } from "@/data/sample";

type Row = {
  id: number;
  probability: number | null;
  confidence: number | null;
  route: "decision" | "review";
  fraud: boolean;
  reason: string;
};

type Outcome = {
  messages: string[];
  results: Row[];
  cutoff: number;
  toolCalls: Record<string, number>;
  reviewError: string | null;
};

function splitMessages(text: string) {
  return text
    .split(/\n\s*---\s*\n/)
    .map((message) => message.trim())
    .filter(Boolean);
}

function field(message: string, name: string) {
  return (
    new RegExp(`^${name}:\\s*(.+)$`, "im").exec(message)?.[1]?.trim() ?? ""
  );
}

export function Desk() {
  const [text, setText] = useState(SAMPLE_MESSAGES);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const count = splitMessages(text).length;

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const messages = splitMessages(text);
      const response = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: text }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "The run failed.");
      setOutcome({ messages, ...body });
    } catch (caught) {
      setOutcome(null);
      setError(caught instanceof Error ? caught.message : "The run failed.");
    } finally {
      setBusy(false);
    }
  }

  const fraudCount = outcome?.results.filter((row) => row.fraud).length ?? 0;
  const reviewed =
    outcome?.results.filter((row) => row.route === "review").length ?? 0;

  return (
    <>
      <div className="panel">
        <label htmlFor="messages">Messages (separate with a line of ---)</label>
        <textarea
          id="messages"
          value={text}
          onChange={(event) => setText(event.target.value)}
          spellCheck={false}
        />
        <div className="row">
          <button
            className="primary"
            onClick={run}
            disabled={busy || count === 0}
          >
            {busy
              ? "Checking…"
              : `Check ${count} message${count === 1 ? "" : "s"}`}
          </button>
          <button onClick={() => setText(SAMPLE_MESSAGES)} disabled={busy}>
            Reset sample
          </button>
        </div>
        {error ? <p className="error">{error}</p> : null}
      </div>

      {outcome ? (
        <>
          <h2>Results</h2>
          <p className="muted">
            {fraudCount} flagged as fraud · {outcome.results.length - reviewed}{" "}
            decided at once · {reviewed} sent to review (confidence below{" "}
            {Math.round(outcome.cutoff * 100)}%)
          </p>
          {outcome.reviewError ? (
            <p className="error">
              The review step failed, so uncertain messages use the fast
              decision only: {outcome.reviewError}
            </p>
          ) : null}
          <div className="panel table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Message</th>
                  <th>Fraud chance</th>
                  <th>Route</th>
                  <th>Verdict</th>
                  <th>Why</th>
                </tr>
              </thead>
              <tbody>
                {outcome.messages.map((message, index) => {
                  const row = outcome.results[index];
                  if (!row) return null;
                  return (
                    <tr key={index}>
                      <td>{index + 1}</td>
                      <td>
                        <strong>
                          {field(message, "Subject") || message.split("\n")[0]}
                        </strong>
                        <div className="muted">{field(message, "From")}</div>
                      </td>
                      <td>
                        {row.probability === null ? (
                          <span className="muted">No score</span>
                        ) : (
                          <>
                            {Math.round(row.probability * 100)}%
                            <div className="meter" aria-hidden="true">
                              <span
                                style={{ width: `${row.probability * 100}%` }}
                              />
                            </div>
                          </>
                        )}
                      </td>
                      <td>
                        <span className="pill">
                          {row.route === "decision" ? "Decision" : "Reviewed"}
                        </span>
                      </td>
                      <td className={row.fraud ? "bad" : "ok"}>
                        <strong>{row.fraud ? "Fraud" : "Legit"}</strong>
                      </td>
                      <td className="muted">{row.reason}</td>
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
    </>
  );
}
