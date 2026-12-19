# Packet splitter (Next.js)

Upload a document packet. Gobhi labels each page (invoice, contract, bank statement, ID, letter) and decides where one document ends and the next starts. The app groups pages into documents.

Inspired by DocJev, the document classify-and-split build on Made with Jev.

## What it shows

- Text extraction on your server. PDFs go through `unpdf`. Gobhi chat history is text only, so Gobhi never receives the file.
- Decision tools labelling many pages in one run.
- The agent key stays on the server. The browser only calls `/api/run`.

## Run

From this folder:

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000. Set `GOBHI_API_KEY` and `GOBHI_AGENT` in `.env.local` first.

## Gobhi agent setup

Enable these platform tools on the agent:

- `gemini_decision_choose`
- `gemini_decision_yes_or_no`

The Gobhi backend needs `AI_GATEWAY_API_KEY` for live runs.

## Try it

Click **Use the sample packet**. It has nine pages and five documents: an invoice, a license, a bank statement, a contract, and a letter. You can also upload your own PDF, `.txt`, or `.md`. For text files, mark pages with a line `=== PAGE 1 ===` or separate them with form feeds.

## Limits

A run takes at most 20 pages and a 5 MB file. Scanned images have no text layer, so run OCR before this step. `RATE_LIMIT_PER_MIN` caps runs per visitor IP (default 12).
