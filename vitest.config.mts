import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: { environment: "node", testTimeout: 30000, hookTimeout: 30000 },
  resolve: {
    alias: {
      "@": path.resolve(dir, "src"),
      "server-only": path.resolve(dir, "src/test/empty.ts"),
    },
  },
});
