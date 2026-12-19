// BoopFace loads its skins with a computed import() that bundlers cannot
// follow. So the package is served as plain files from /boopface and the
// browser imports it at runtime. Runs after install and before dev/build.
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules", "boopface");
const to = join(root, "public", "boopface");

if (!existsSync(from)) {
  console.warn("boopface is not installed yet; skipping copy.");
  process.exit(0);
}

rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
cpSync(join(from, "boopface.js"), join(to, "boopface.js"));
cpSync(join(from, "src"), join(to, "src"), {
  recursive: true,
  filter: (source) => !source.endsWith(".map"),
});
cpSync(join(from, "LICENSE"), join(to, "LICENSE"));
