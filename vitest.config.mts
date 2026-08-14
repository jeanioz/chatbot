import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  test: {
    coverage: {
      exclude: [
        "lib/db/migrate.ts",
        "lib/db/migrations/**",
        "lib/ai/models.mock.ts",
        "lib/ai/models.test.ts",
      ],
      include: ["lib/**/*.ts"],
      provider: "v8",
      reporter: ["text", "json-summary"],
    },
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
  },
});
