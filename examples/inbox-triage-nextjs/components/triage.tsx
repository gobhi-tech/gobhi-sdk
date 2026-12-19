"use client";

import { useState } from "react";
import { SAMPLE_EMAILS } from "@/data/sample";

type Row = {
  id: number;
  bucket: string;
  urgent: boolean;
  priority: number;
  reason: string;
} | null;

type Outcome = {
  emails: string[];
  results: Row[];
  toolCalls: Record<string, number>;
};

const BUCKET_LABEL: Record<string, string> = {
  action: "Action needed",
  waiting: "Waiting",
  fyi: "FYI",
  newsletter: "Newsletter",
  receipt: "Receipt",
  spam: "Spam",
};

function splitEmails(text: string) {
  return text
    .split(/\n\s*---\s*\n/)
    .map((email) => email.trim())
    .filter(Boolean);
}

function field(email: string, name: string) {
  return new RegExp(`^${name}:\\s*(.+)$`, "im").exec(email)?.[1]?.trim() ?? "";
}

export function Triage() {
  const [text, setText] = useState(SAMPLE_EMAILS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const count = splitEmails(text).length;

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const emails = splitEmails(text);
      const response = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emails: text }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "The run failed.");
      setOutcome({ emails, results: body.results, toolCalls: body.toolCalls });
    } catch (caught) {
      setOutcome(null);
      setError(caught instanceof Error ? caught.message : "The run failed.");
    } finally {
      setBusy(false);
    }
  }

  const counts = new Map<string, number>();
  for (const row of outcome?.results ?? []) {
    if (row) counts.set(row.bucket, (counts.get(row.bucket) ?? 0) + 1);
  }

  return (
    <>
      <div className="panel">
        <label htmlFor="emails">Emails (separate with a line of ---)</label>
        <textarea
          id="emails"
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
              ? "Triaging…"
              : `Triage ${count} email${count === 1 ? "" : "s"}`}
          </button>
          <button onClick={() => setText(SAMPLE_EMAILS)} disabled={busy}>
            Reset sample
          </button>
        </div>
        {error ? <p className="error">{error}</p> : null}
      </div>

      {outcome ? (
        <>
          <h2>Results</h2>
          <p className="muted">
            {[...counts.entries()]
              .map(([bucket, n]) => `${n} ${BUCKET_LABEL[bucket] ?? bucket}`)
              .join(" · ")}
          </p>
          <div className="panel table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Email</th>
                  <th>Bucket</th>
                  <th>Urgent</th>
                  <th>Priority</th>
                  <th>Why</th>
                </tr>
              </thead>
              <tbody>
                {outcome.emails.map((email, index) => {
                  const row = outcome.results[index];
                  return (
                    <tr key={index}>
                      <td>{index + 1}</td>
                      <td>
                        <strong>
                          {field(email, "Subject") || email.split("\n")[0]}
                        </strong>
                        <div className="muted">{field(email, "From")}</div>
                      </td>
                      {row ? (
                        <>
                          <td>
                            <span className="pill">
                              {BUCKET_LABEL[row.bucket] ?? row.bucket}
                            </span>
                          </td>
                          <td className={row.urgent ? "bad" : "muted"}>
                            {row.urgent ? "Urgent" : "No"}
                          </td>
                          <td>{row.priority} / 5</td>
                          <td className="muted">{row.reason}</td>
                        </>
                      ) : (
                        <td colSpan={4} className="muted">
                          No answer for this email.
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
    </>
  );
}
