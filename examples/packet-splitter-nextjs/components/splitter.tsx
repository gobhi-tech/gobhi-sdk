"use client";

import { useRef, useState } from "react";

type PageRow = {
  page: number;
  type: string;
  startsNewDocument: boolean;
  title: string;
  preview: string;
};

type DocumentRow = {
  type: string;
  title: string;
  startPage: number;
  endPage: number;
};

type Outcome = {
  source: string;
  pages: PageRow[];
  documents: DocumentRow[];
  toolCalls: Record<string, number>;
};

function label(type: string) {
  return type.replace("_", " ");
}

function range(doc: DocumentRow) {
  return doc.startPage === doc.endPage
    ? `Page ${doc.startPage}`
    : `Pages ${doc.startPage}–${doc.endPage}`;
}

export function Splitter() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function run(useSample: boolean) {
    setBusy(true);
    setError(null);
    try {
      let response: Response;
      if (useSample || !file) {
        response = await fetch("/api/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sample: true }),
        });
      } else {
        const form = new FormData();
        form.set("file", file);
        response = await fetch("/api/run", { method: "POST", body: form });
      }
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
    <>
      <div className="panel">
        <label htmlFor="packet">Packet (PDF, .txt, or .md)</label>
        <input
          id="packet"
          ref={input}
          type="file"
          accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
        <div className="row">
          <button
            className="primary"
            onClick={() => run(false)}
            disabled={busy || !file}
          >
            {busy ? "Splitting…" : "Split my file"}
          </button>
          <button
            onClick={() => {
              setFile(null);
              if (input.current) input.current.value = "";
              void run(true);
            }}
            disabled={busy}
          >
            Use the sample packet (9 pages)
          </button>
        </div>
        <p className="muted">
          Text is extracted on the server. Scanned images need OCR first.
        </p>
        {error ? <p className="error">{error}</p> : null}
      </div>

      {outcome ? (
        <>
          <h2>
            {outcome.documents.length} document
            {outcome.documents.length === 1 ? "" : "s"} in {outcome.source}
          </h2>
          <div className="grid two">
            {outcome.documents.map((doc) => (
              <div className="panel" key={doc.startPage}>
                <span className="pill">{label(doc.type)}</span>
                <p>
                  <strong>{doc.title}</strong>
                </p>
                <p className="muted">{range(doc)}</p>
              </div>
            ))}
          </div>

          <h2>Page by page</h2>
          <div className="panel table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Page</th>
                  <th>Type</th>
                  <th>Starts a document</th>
                  <th>Text</th>
                </tr>
              </thead>
              <tbody>
                {outcome.pages.map((page) => (
                  <tr key={page.page}>
                    <td>{page.page}</td>
                    <td>
                      <span className="pill">{label(page.type)}</span>
                    </td>
                    <td className={page.startsNewDocument ? "ok" : "muted"}>
                      {page.startsNewDocument ? "Yes" : "No"}
                    </td>
                    <td className="muted">{page.preview}</td>
                  </tr>
                ))}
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
