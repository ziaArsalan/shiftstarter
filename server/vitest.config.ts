import { defineConfig } from "vitest/config";

// Server tests (Q-D2). Pure unit tests plus DB-backed integration tests
// (tests/integration/**, incl. the A2 assign-transaction race test).
// tests/setup/localDb.ts pins DATABASE_URL to a LOCAL Postgres and refuses any
// other host — integration tests never touch the hosted Supabase project.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    setupFiles: ["tests/setup/localDb.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
