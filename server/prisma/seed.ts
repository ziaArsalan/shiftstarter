import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { createClient } from "@supabase/supabase-js";

/**
 * Idempotent seed:
 *  1. Platform RewardPolicy singleton (ADR-015: worker $5 / owner $10, minimums $50 / $100).
 *  2. PharmacyChain catalog (22 chains, logoUrl null — logos uploaded via ChainsPage).
 *  3. Super admin — a Supabase auth user carrying app_metadata.platform_role =
 *     SUPER_ADMIN, mirrored to a Profile row (Profile.id = the auth UUID).
 *
 * Requires SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD and the Supabase
 * service-role credentials in server/.env. Never logs secret values.
 */
const prisma = new PrismaClient();

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

async function seedRewardPolicy() {
  // Singleton (ADR-015); the M3b migration also inserts it.
  const existing = await prisma.rewardPolicy.findFirst();
  if (existing) {
    console.log(
      `[seed] Platform RewardPolicy present (worker ${existing.workerEarnCents} / owner ${existing.ownerEarnCents} cents).`,
    );
    return;
  }
  const policy = await prisma.rewardPolicy.create({
    data: {
      id: "platform",
      workerEarnCents: 500,
      ownerEarnCents: 1000,
      workerMinRedeemCents: 5000,
      ownerMinRedeemCents: 10000,
      currency: "cad",
      active: true,
    },
  });
  console.log(
    `[seed] Platform RewardPolicy created (worker ${policy.workerEarnCents} / owner ${policy.ownerEarnCents} cents).`,
  );
}

/**
 * Pharmacy-chain catalog (ADR-012): the 22 chains the client supplied logos for.
 * logoUrl is deliberately left null — logo binaries are NOT committed. The super
 * admin uploads each logo via ChainsPage (stored in Supabase Storage) or pastes a
 * hosted URL there. Until then the apps render a monogram placeholder.
 * Idempotent: existing rows are matched by slug and their logoUrl is never touched.
 */
const CHAIN_CATALOG: ReadonlyArray<{ name: string; slug: string }> = [
  { name: "Brunet", slug: "brunet" },
  { name: "Costco Pharmacy", slug: "costco-pharmacy" },
  { name: "Familiprix", slug: "familiprix" },
  { name: "Guardian", slug: "guardian" },
  { name: "IDA", slug: "ida" },
  { name: "Jean Coutu", slug: "jean-coutu" },
  { name: "Lawtons", slug: "lawtons" },
  { name: "Loblaws", slug: "loblaws" },
  { name: "London Drugs", slug: "london-drugs" },
  { name: "Main Drug Mart", slug: "main-drug-mart" },
  { name: "Metro", slug: "metro" },
  { name: "Neighbourly Pharmacy", slug: "neighbourly-pharmacy" },
  { name: "No Frills Pharmacy", slug: "no-frills-pharmacy" },
  { name: "PharmaChoice", slug: "pharmachoice" },
  { name: "Pharmasave", slug: "pharmasave" },
  { name: "Proxim", slug: "proxim" },
  { name: "RemedysRx", slug: "remedysrx" },
  { name: "Rexall", slug: "rexall" },
  { name: "Shoppers Drug Mart", slug: "shoppers-drug-mart" },
  { name: "Sobeys", slug: "sobeys" },
  { name: "Uniprix", slug: "uniprix" },
  { name: "Walmart Pharmacy", slug: "walmart-pharmacy" },
];

async function seedChains() {
  const existing = await prisma.pharmacyChain.findMany({ select: { slug: true } });
  const have = new Set(existing.map((c) => c.slug));
  const toAdd = CHAIN_CATALOG.filter((c) => !have.has(c.slug));
  for (const c of toAdd) {
    // logoUrl intentionally omitted (null) — see CHAIN_CATALOG comment.
    await prisma.pharmacyChain.upsert({
      where: { slug: c.slug },
      update: {},
      create: { name: c.name, slug: c.slug },
    });
  }
  console.log(
    `[seed] PharmacyChain catalog: ${CHAIN_CATALOG.length - toAdd.length} already present, ${toAdd.length} added.`,
  );
}

async function seedSuperAdmin() {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;

  if (!email || !password) {
    console.warn("[seed] SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD not set — skipping super admin.");
    return;
  }
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    console.error("[seed] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY required to seed the super admin.");
    process.exit(1);
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const appMetadata = { platform_role: "SUPER_ADMIN" };

  // Create the auth user, or locate + update the existing one.
  let userId: string | undefined;
  const created = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: appMetadata,
  });

  if (created.data.user) {
    userId = created.data.user.id;
    console.log("[seed] Super-admin Supabase user created.");
  } else {
    // Likely already exists — find it by paging the user list.
    let page = 1;
    while (!userId) {
      const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw error;
      const match = data.users.find((u) => u.email?.toLowerCase() === email);
      if (match) {
        userId = match.id;
        await supabase.auth.admin.updateUserById(match.id, { app_metadata: appMetadata });
        console.log("[seed] Existing super-admin user found; claim re-applied.");
        break;
      }
      if (data.users.length < 200) break;
      page += 1;
    }
  }

  if (!userId) {
    console.error("[seed] Could not create or locate the super-admin auth user.");
    process.exit(1);
  }

  const profile = await prisma.profile.upsert({
    where: { id: userId },
    update: { platformRole: "SUPER_ADMIN", status: "ACTIVE", email },
    create: { id: userId, email, platformRole: "SUPER_ADMIN", status: "ACTIVE" },
  });
  console.log(`[seed] Super-admin Profile ready: ${profile.email}`);
}

async function main() {
  await seedRewardPolicy();
  await seedChains();
  await seedSuperAdmin();
}

main()
  .catch((err) => {
    console.error("[seed] Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
