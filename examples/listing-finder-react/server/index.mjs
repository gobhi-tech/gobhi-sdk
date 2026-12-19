import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { handleApi } from "./api.mjs";
import { loadEnv } from "./gobhi.mjs";

loadEnv();

const STATIC_DIR = "public";
const root = fileURLToPath(new URL(`../${STATIC_DIR}/`, import.meta.url));
const port = Number(process.env.PORT) || 3000;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".csv": "text/csv; charset=utf-8",
};

async function serveStatic(req, res) {
  const pathname = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let file = normalize(join(root, pathname));
  if (file !== root.slice(0, -1) && !file.startsWith(root)) {
    res.statusCode = 403;
    res.end("Forbidden");
    return;
  }
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
  } catch {
    file = join(root, "index.html");
  }
  try {
    const body = await readFile(file);
    res.setHeader(
      "Content-Type",
      TYPES[extname(file)] ?? "application/octet-stream",
    );
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end(
      `Not found. Run "npm run build" first (expected ${STATIC_DIR}${sep}).`,
    );
  }
}

createServer(async (req, res) => {
  if (await handleApi(req, res)) return;
  await serveStatic(req, res);
}).listen(port, () => {
  console.log(`Listening on http://localhost:${port}`);
});
