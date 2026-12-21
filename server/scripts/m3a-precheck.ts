/**
 * M3a migration pre-check — READ ONLY.
 *
 * The M3a migration (prisma/migrations/*_m3a_shifts_change_requests) is only
 * safe when:
 *   - "Booking" has zero rows (new agreed-terms columns are NOT NULL with no default);
 *   - no "Application" row holds a non-null "proposedRate" (the column is dropped).
 *
 * Runs every query inside a `SET TRANSACTION READ ONLY` transaction, so it cannot
 * write. Prints counts only, never connection details. Run before applying:
 *   npx tsx scripts/m3a-precheck.ts
 * Exit code 1 when the migration is NOT safe to apply.
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

// PRECHECK_USE_DIRECT=1 uses DIRECT_URL instead of the pooled DATABASE_URL.
const directUrl = process.env.PRECHECK_USE_DIRECT === "1" ? process.env.DIRECT_URL : undefined;
const prisma = new PrismaClient({
  log: ["error"],
  ...(directUrl ? { datasources: { db: { url: directUrl } } } : {}),
});

async function main() {
  const counts = await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
    const one = async (sql: string) =>
      ((await tx.$queryRawUnsafe(sql)) as Array<{ n: number }>)[0]?.n ?? -1;
    return {
      bookingRows: await one(`SELECT count(*)::int AS n FROM "Booking"`),
      applicationRows: await one(`SELECT count(*)::int AS n FROM "Application"`),
      applicationProposedRateNonNull: await one(
        `SELECT count(*)::int AS n FROM "Application" WHERE "proposedRate" IS NOT NULL`,
      ),
      shiftRows: await one(`SELECT count(*)::int AS n FROM "Shift"`),
    };
  });

  console.log(JSON.stringify(counts));
  const safe = counts.bookingRows === 0 && counts.applicationProposedRateNonNull === 0;
  console.log(safe ? "M3a pre-check: SAFE to apply" : "M3a pre-check: NOT SAFE — do not apply");
  if (!safe) process.exitCode = 1;
}

main()
  .catch((err: unknown) => {
    // Redact anything that looks like a connection string before printing.
    const msg = err instanceof Error ? err.message : String(err);
    console.error("M3a pre-check failed:", msg.replace(/postgres(ql)?:\/\/\S+/gi, "<redacted-url>"));
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
