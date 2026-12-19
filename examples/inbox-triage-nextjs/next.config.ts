import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const appDir = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  transpilePackages: ["gobhi-sdk"],
  turbopack: {
    // This example links gobhi-sdk to the repo root, so Turbopack has to
    // watch that directory as well as this app. A copied app that installs
    // gobhi-sdk from npm can delete this block.
    root: path.join(appDir, "../.."),
  },
};

export default nextConfig;
