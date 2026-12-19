import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { handleApi } from "./server/api.mjs";
import { loadEnv } from "./server/gobhi.mjs";

/**
 * Serves /api/* from the same Node code that `npm start` uses, so the Gobhi
 * key is read by this process and never bundled into the browser build.
 */
function gobhiApi() {
  const attach = (server) => {
    loadEnv();
    server.middlewares.use((req, res, next) => {
      handleApi(req, res).then((handled) => {
        if (!handled) next();
      }, next);
    });
  };
  return {
    name: "gobhi-api",
    configureServer: attach,
    configurePreviewServer: attach,
  };
}

export default defineConfig({
  plugins: [react(), gobhiApi()],
});
