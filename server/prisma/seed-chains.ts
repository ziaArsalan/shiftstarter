import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { seedChains } from "./chain-catalog.js";

/** Refreshes only the chain catalog. Unlike `npm run seed`, it never touches the super admin. */
const prisma = new PrismaClient();

seedChains(prisma)
  .catch((err) => {
    console.error("[seed] Chain catalog failed:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
