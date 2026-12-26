import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Next.js swaps this for an empty file on the server. The tests run server code as well.
      "server-only": "next/dist/compiled/server-only/empty.js",
    },
  },
  test: { include: ["src/**/*.test.ts"] },
});
