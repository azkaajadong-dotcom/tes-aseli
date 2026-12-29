import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // The `server-only` marker throws outside a React Server Component
      // bundle. Tests run under Node, so map it to a harmless stub.
      "server-only": fileURLToPath(
        new URL("./tests/stubs/server-only.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    // Integration tests need a running Postgres (TEST_DATABASE_URL); they
    // self-skip when it is unavailable.
    testTimeout: 15000,
    hookTimeout: 30000,
    restoreMocks: true,
    clearMocks: true,
  },
});
