const SAMPLE = `/blog/seo-basics | SEO basics for small shops | Beginner guide to keywords, titles, and meta descriptions
/blog/keyword-research | How to do keyword research | Step by step keyword research with free tools
/blog/link-building | Link building without spam | Earning backlinks through content and partnerships
/blog/internal-linking | Internal linking guide | How internal links pass authority between pages
/pricing | Pricing | Plans for small teams and agencies
/features/audit | Site audit tool | Crawl your site and find broken links and slow pages
/blog/page-speed | Page speed checklist | Fix slow pages with image, cache, and script tips
/case-studies/bloomshop | BloomShop case study | How a flower shop doubled organic traffic in six months`;

const $ = (id) => document.getElementById(id);
const pages = $("pages");
const run = $("run");
const reset = $("reset");
const download = $("download");
const errorBox = $("error");
const results = $("results");
const rows = $("rows");
const trace = $("trace");

let plan = null;

pages.value = SAMPLE;
reset.addEventListener("click", () => {
  pages.value = SAMPLE;
});

function showError(message) {
  errorBox.textContent = message ?? "";
  errorBox.hidden = !message;
}

function cell(text, className) {
  const td = document.createElement("td");
  td.textContent = text;
  if (className) td.className = className;
  return td;
}

function render() {
  rows.replaceChildren();
  plan.pages.forEach((page, index) => {
    const link = plan.links[index];
    const tr = document.createElement("tr");
    const from = document.createElement("td");
    const strong = document.createElement("strong");
    strong.textContent = page.title;
    const url = document.createElement("div");
    url.className = "muted";
    url.textContent = page.url;
    from.append(strong, url);
    tr.append(from);
    if (link) {
      const to = document.createElement("td");
      const toTitle = document.createElement("strong");
      toTitle.textContent = link.toTitle;
      const toUrl = document.createElement("div");
      toUrl.className = "muted";
      toUrl.textContent = link.toUrl;
      to.append(toTitle, toUrl);
      const pill = document.createElement("td");
      const span = document.createElement("span");
      span.className = "pill";
      span.textContent = link.anchor;
      pill.append(span);
      tr.append(to, pill, cell(link.reason, "muted"));
    } else {
      const none = cell("No link suggested for this page.", "muted");
      none.colSpan = 3;
      tr.append(none);
    }
    rows.append(tr);
  });
  const counts = Object.entries(plan.toolCalls);
  trace.textContent =
    "Gobhi tool calls: " +
    (counts.length === 0
      ? "none (the agent answered directly)"
      : counts.map(([tool, n]) => `${tool} ×${n}`).join(", "));
  results.hidden = false;
  download.hidden = !plan.links.some(Boolean);
}

run.addEventListener("click", async () => {
  run.disabled = true;
  run.textContent = "Planning…";
  showError(null);
  try {
    const response = await fetch("/api/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pages: pages.value }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error ?? "The run failed.");
    plan = body;
    render();
  } catch (caught) {
    plan = null;
    results.hidden = true;
    download.hidden = true;
    showError(caught instanceof Error ? caught.message : "The run failed.");
  } finally {
    run.disabled = false;
    run.textContent = "Plan links";
  }
});

/** Quote a CSV field and neutralize spreadsheet formulas. */
function csvField(value) {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

download.addEventListener("click", () => {
  const lines = [["from_url", "to_url", "anchor_text"].map(csvField).join(",")];
  plan.pages.forEach((page, index) => {
    const link = plan.links[index];
    if (link)
      lines.push([page.url, link.toUrl, link.anchor].map(csvField).join(","));
  });
  const blob = new Blob([lines.join("\n")], { type: "text/csv" });
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(blob);
  anchor.download = "link-plan.csv";
  anchor.click();
  URL.revokeObjectURL(anchor.href);
});
