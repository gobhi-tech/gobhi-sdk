import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const appDir = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  transpilePackages: ["gobhi-sdk"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // The example links gobhi-sdk to the repo root, so Turbopack has to
    // watch that directory as well as this app.
    root: path.join(appDir, "../.."),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
