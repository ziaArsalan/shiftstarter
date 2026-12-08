/**
 * Vitest setup (runs before every test file's imports). DB-backed tests must
 * only ever touch a LOCAL Postgres. We set DATABASE_URL explicitly instead of
 * relying on whatever server/.env holds, and refuse any non-local host.
 *
 * Override with TEST_DATABASE_URL (must still be local). The URL is never printed.
 */
const DEFAULT_LOCAL_URL = "postgresql://postgres@127.0.0.1:5433/shiftstarter_dev";
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

const url = process.env.TEST_DATABASE_URL ?? DEFAULT_LOCAL_URL;
let host: string;
try {
  host = new URL(url).hostname;
} catch {
  throw new Error("TEST_DATABASE_URL is not a valid URL");
}
if (!LOCAL_HOSTS.has(host)) {
  throw new Error("Refusing to run tests against a non-local database host. Point TEST_DATABASE_URL at localhost.");
}

process.env.DATABASE_URL = url;
process.env.DIRECT_URL = url;
