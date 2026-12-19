import { SAMPLE_PACKET } from "@/data/sample";
import { InputError, runTask } from "@/lib/gobhi";
import { checkRate, fail, readBody } from "@/lib/guard";

export const maxDuration = 300;

const TOOLS = ["gemini_decision_choose", "gemini_decision_yes_or_no"];

const TYPES = [
  "invoice",
  "contract",
  "bank_statement",
  "id_document",
  "letter",
  "other",
] as const;

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PAGES = 20;
const PAGE_CHARS = 1500;

type PageRow = {
  page: number;
  type: (typeof TYPES)[number];
  startsNewDocument: boolean;
  title: string;
  preview: string;
};

type DocumentRow = {
  type: (typeof TYPES)[number];
  title: string;
  startPage: number;
  endPage: number;
};

function splitPages(text: string): string[] {
  if (/^=== PAGE \d+ ===$/m.test(text)) {
    return text
      .split(/^=== PAGE \d+ ===$/m)
      .map((page) => page.trim())
      .filter(Boolean);
  }
  return text
    .split("\f")
    .map((page) => page.trim())
    .filter(Boolean);
}

/** Text extraction happens here, so Gobhi only ever sees plain text. */
async function extractPages(
  request: Request,
): Promise<{ source: string; pages: string[] }> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      throw new InputError("Choose a file to upload.");
    }
    if (file.size > MAX_BYTES) throw new InputError("Keep the file under 5 MB.");
    const name = file.name.toLowerCase();
    if (name.endsWith(".pdf")) {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
      const { text } = await extractText(pdf, { mergePages: false });
      return {
        source: file.name,
        pages: text.map((page) => page.trim()).filter(Boolean),
      };
    }
    if (name.endsWith(".txt") || name.endsWith(".md")) {
      return { source: file.name, pages: splitPages(await file.text()) };
    }
    throw new InputError("Upload a PDF, .txt, or .md file.");
  }

  const body = await readBody(request);
  if (body.sample === true) {
    return { source: "sample packet", pages: splitPages(SAMPLE_PACKET) };
  }
  throw new InputError("Upload a file or use the sample packet.");
}

function buildPrompt(pages: string[]) {
  const numbered = pages
    .map((page, index) => `[page ${index + 1}]\n${page.slice(0, PAGE_CHARS)}`)
    .join("\n\n");
  return `You split a scanned document packet. There are ${pages.length} pages below, each with a page number in square brackets.

For every page decide:
- type: one of ${TYPES.map((t) => `"${t}"`).join(", ")}
- starts_new_document: true if this page is the first page of a different document than the previous page, otherwise false. Page 1 always starts a document. A page marked "continued" or "page 2 of 2" belongs to the previous document.
- title: a short title for the document this page belongs to

Use gemini_decision_choose for the type and gemini_decision_yes_or_no for starts_new_document. For starts_new_document pass the previous page and this page together as the state. Make the calls for all pages in parallel in a single step. If that is not possible, write one short script with gobhi_run_tool_script and Promise.all.

Reply with only JSON, no markdown:
{"pages":[{"page":1,"type":"invoice","starts_new_document":true,"title":"Invoice INV-2041"}]}

Pages:
${numbered}`;
}

function normalize(data: unknown, pages: string[]) {
  const list =
    data && typeof data === "object" && "pages" in data
      ? (data as { pages: unknown }).pages
      : data;
  const byPage = new Map<number, Record<string, unknown>>();
  if (Array.isArray(list)) {
    for (const item of list) {
      if (item && typeof item === "object") {
        const row = item as Record<string, unknown>;
        byPage.set(Number(row.page), row);
      }
    }
  }

  const rows: PageRow[] = pages.map((text, index) => {
    const page = index + 1;
    const row = byPage.get(page);
    const type = TYPES.find((t) => t === row?.type) ?? "other";
    return {
      page,
      type,
      startsNewDocument: page === 1 || row?.starts_new_document === true,
      title: typeof row?.title === "string" ? row.title : "",
      preview: text.replace(/\s+/g, " ").slice(0, 90),
    };
  });

  const documents: DocumentRow[] = [];
  for (const row of rows) {
    const last = documents[documents.length - 1];
    if (!last || row.startsNewDocument) {
      documents.push({
        type: row.type,
        title: row.title || row.type.replace("_", " "),
        startPage: row.page,
        endPage: row.page,
      });
    } else {
      last.endPage = row.page;
    }
  }
  return { rows, documents };
}

export async function POST(request: Request) {
  try {
    checkRate(request);
    const { source, pages } = await extractPages(request);
    if (pages.length === 0) {
      throw new InputError(
        "No text found. Scanned images need OCR before they reach Gobhi.",
      );
    }
    if (pages.length > MAX_PAGES) {
      throw new InputError(`Send at most ${MAX_PAGES} pages per run.`);
    }
    const out = await runTask({
      prompt: buildPrompt(pages),
      tools: TOOLS,
      signal: request.signal,
    });
    const { rows, documents } = normalize(out.data, pages);
    return Response.json({
      source,
      pages: rows,
      documents,
      toolCalls: out.toolCalls,
    });
  } catch (error) {
    return fail(error);
  }
}
