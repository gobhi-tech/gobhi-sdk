import { context } from "esbuild";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

// Rebuild the browser bundle on every change, then start the same server as `npm start`.
const watcher = await context({
  entryPoints: [`${root}src/main.jsx`],
  outfile: `${root}public/assets/app.js`,
  bundle: true,
  format: "esm",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"development"' },
  sourcemap: true,
  logLevel: "info",
});
await watcher.rebuild();
await watcher.watch();
await import("../server/index.mjs");
