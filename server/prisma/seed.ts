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

function slugify(name: string) {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

const CHAIN_CATALOG: ReadonlyArray<{ name: string; category?: string; provinces?: string[]; storeCount?: number }> = [
  { name: "Accès pharma", category: "Banner", provinces: ["QC"], storeCount: 40 },
  { name: "Allied Pharmacists Inc.", category: "Independent Network" },
  { name: "Apple Drugs", category: "Banner", provinces: ["AB", "BC"], storeCount: 10 },
  { name: "Atlantic Superstore", category: "Grocery", provinces: ["NB", "NL", "NS", "PE"], storeCount: 60 },
  { name: "Bayshore Specialty Rx", category: "Specialty" },
  { name: "BioScript Pharmacy", category: "Specialty", storeCount: 50 },
  { name: "Brunet", category: "Banner", provinces: ["QC"], storeCount: 200 },
  { name: "Calgary Co-op Pharmacy", category: "Co-op", provinces: ["AB"], storeCount: 25 },
  { name: "Care & Cure", category: "Independent Network" },
  { name: "Care Pharmacies", category: "Independent Network" },
  { name: "CareRx", category: "Long-Term Care", storeCount: 150 },
  { name: "Central Drugs", category: "Independent Network" },
  { name: "Choices Markets", category: "Grocery", provinces: ["BC"], storeCount: 10 },
  { name: "Co-op Pharmacy (Federated Co-operatives)", category: "Co-op", provinces: ["AB", "SK", "MB", "BC"], storeCount: 180 },
  { name: "Costco Pharmacy", category: "Retail", provinces: ["ON", "QC", "AB", "BC", "SK", "MB", "NB", "NS", "NL"], storeCount: 100 },
  { name: "Dominion", category: "Grocery", provinces: ["NL"], storeCount: 30 },
  { name: "DRUGStore Pharmacy", category: "Banner" },
  { name: "Extra Foods", category: "Grocery", provinces: ["BC", "AB", "SK", "MB"], storeCount: 40 },
  { name: "Familiprix", category: "Banner", provinces: ["QC"], storeCount: 400 },
  { name: "Food Basics Pharmacy", category: "Grocery", provinces: ["ON"], storeCount: 100 },
  { name: "Foodland", category: "Grocery", provinces: ["ON"], storeCount: 120 },
  { name: "Fortinos", category: "Grocery", provinces: ["ON"], storeCount: 25 },
  { name: "FreshCo Pharmacy", category: "Grocery", provinces: ["ON", "BC", "AB", "MB"], storeCount: 90 },
  { name: "Guardian", category: "Banner", provinces: ["ON", "AB", "BC", "SK", "MB", "NB", "NS", "PE", "NL"], storeCount: 350 },
  { name: "Herbie's Drug Warehouse", category: "Banner", provinces: ["AB"], storeCount: 5 },
  { name: "Hooper's Pharmacy", category: "Banner", provinces: ["ON"], storeCount: 15 },
  { name: "I.D.A.", category: "Banner", provinces: ["ON", "AB", "BC", "SK", "MB", "NB", "NS", "PE", "NL"], storeCount: 800 },
  { name: "IGA Pharmacy", category: "Grocery", provinces: ["QC", "BC", "AB"], storeCount: 260 },
  { name: "Jean Coutu", category: "Banner", provinces: ["QC", "NB", "ON"], storeCount: 420 },
  { name: "Lawtons Drugs", category: "Banner", provinces: ["NS", "NB", "NL", "PE"], storeCount: 80 },
  { name: "Loblaws Pharmacy", category: "Grocery", provinces: ["ON", "QC", "AB", "BC", "MB", "SK", "NB", "NS", "NL", "PE"], storeCount: 300 },
  { name: "London Drugs", category: "Retail", provinces: ["BC", "AB", "SK", "MB"], storeCount: 80 },
  { name: "Longo's Pharmacy", category: "Grocery", provinces: ["ON"], storeCount: 40 },
  { name: "Macdonald's Prescriptions", category: "Independent Network", provinces: ["BC"], storeCount: 10 },
  { name: "Main Drug Mart", category: "Banner", provinces: ["ON"], storeCount: 25 },
  { name: "MarketPlace IGA Pharmacy", category: "Grocery", provinces: ["QC"] },
  { name: "Maxi Pharmacy", category: "Grocery", provinces: ["QC", "ON"], storeCount: 150 },
  { name: "Medicine Shoppe Pharmacy", category: "Banner", provinces: ["AB", "BC", "SK", "MB", "ON", "QC"], storeCount: 200 },
  { name: "MediSystem Pharmacy", category: "Long-Term Care" },
  { name: "Metro Pharmacy", category: "Grocery", provinces: ["ON", "QC"], storeCount: 250 },
  { name: "mettra Pharmacy", category: "Independent Network" },
  { name: "Mint Health + Drugs", category: "Banner", provinces: ["AB", "BC"], storeCount: 30 },
  { name: "Murphy's Pharmacies", category: "Banner", provinces: ["PE"], storeCount: 15 },
  { name: "Neighbourly Pharmacy", category: "Independent Network", storeCount: 300 },
  { name: "No Frills Pharmacy", category: "Grocery", provinces: ["ON", "AB", "BC", "MB", "SK"], storeCount: 200 },
  { name: "Northern / NorthMart Pharmacy", category: "Remote", provinces: ["ON", "MB", "NT", "NU", "QC"], storeCount: 40 },
  { name: "OnPharm-United", category: "Independent Network" },
  { name: "Peoples Pharmacy", category: "Banner", provinces: ["BC", "AB"], storeCount: 50 },
  { name: "PharmaChoice", category: "Banner", provinces: ["ON", "AB", "BC", "SK", "MB", "NB", "NS", "PE", "NL", "NT"], storeCount: 900 },
  { name: "Pharmaprix", category: "Banner", provinces: ["QC"], storeCount: 200 },
  { name: "Pharmasave", category: "Banner", provinces: ["ON", "AB", "BC", "SK", "MB", "NB", "NS", "PE", "NL", "NT", "YT"], storeCount: 650 },
  { name: "PriceSmart Foods Pharmacy", category: "Grocery", provinces: ["BC"], storeCount: 10 },
  { name: "Provigo Pharmacy", category: "Grocery", provinces: ["QC"], storeCount: 70 },
  { name: "Proxim", category: "Banner", provinces: ["QC"], storeCount: 300 },
  { name: "Pure Integrative Pharmacy", category: "Specialty", provinces: ["BC"], storeCount: 5 },
  { name: "Quality Foods Pharmacy", category: "Grocery", provinces: ["BC"], storeCount: 10 },
  { name: "Real Canadian Superstore", category: "Grocery", provinces: ["ON", "AB", "BC", "SK", "MB"], storeCount: 100 },
  { name: "Remedy'sRx", category: "Banner", provinces: ["ON", "AB", "BC", "SK", "MB", "NB", "NS", "PE", "NL"], storeCount: 600 },
  { name: "Rexall", category: "Banner", provinces: ["ON", "AB", "BC", "SK", "MB"], storeCount: 400 },
  { name: "Rubicon Pharmacies", category: "Independent Network", provinces: ["AB", "BC", "SK"], storeCount: 35 },
  { name: "Rx Drug Mart", category: "Banner", provinces: ["ON"], storeCount: 50 },
  { name: "Rx HealthMed", category: "Independent Network" },
  { name: "Rxellence", category: "Independent Network" },
  { name: "Safeway Pharmacy", category: "Grocery", provinces: ["AB", "BC", "SK", "MB"], storeCount: 180 },
  { name: "Save-On-Foods Pharmacy", category: "Grocery", provinces: ["BC", "AB", "SK", "MB"], storeCount: 180 },
  { name: "SE Health Pharmacy", category: "Specialty" },
  { name: "Shoppers Drug Mart", category: "Banner", provinces: ["ON", "AB", "BC", "SK", "MB", "NB", "NS", "PE", "NL", "NT", "YT", "NU"], storeCount: 1300 },
  { name: "Shoppers Simply Pharmacy", category: "Banner", provinces: ["ON", "AB", "BC"], storeCount: 50 },
  { name: "Sobeys Pharmacy", category: "Grocery", provinces: ["ON", "AB", "NS", "NB", "NL", "PE"], storeCount: 200 },
  { name: "Super C Pharmacy", category: "Grocery", provinces: ["QC", "ON"], storeCount: 90 },
  { name: "T&T Supermarket Pharmacy", category: "Grocery", provinces: ["ON", "BC", "AB"], storeCount: 30 },
  { name: "Thrifty Foods Pharmacy", category: "Grocery", provinces: ["BC"], storeCount: 25 },
  { name: "Total Health Pharmacy", category: "Independent Network", provinces: ["ON"], storeCount: 20 },
  { name: "Uniprix", category: "Banner", provinces: ["QC"], storeCount: 350 },
  { name: "Urban Fare Pharmacy", category: "Grocery", provinces: ["BC"], storeCount: 5 },
  { name: "Valu Lots Pharmacy", category: "Grocery" },
  { name: "Valu-mart Pharmacy", category: "Grocery", provinces: ["ON"], storeCount: 60 },
  { name: "Value Drug Mart", category: "Banner", provinces: ["AB"], storeCount: 40 },
  { name: "Walmart Pharmacy", category: "Retail", provinces: ["ON", "QC", "AB", "BC", "SK", "MB", "NB", "NS", "NL", "PE"], storeCount: 400 },
  { name: "Wholehealth Pharmacy Partners", category: "Independent Network", storeCount: 100 },
  { name: "Wholesale Club Pharmacy", category: "Grocery" },
  { name: "Your Independent Grocer Pharmacy", category: "Grocery", provinces: ["ON", "AB", "BC"], storeCount: 100 },
  { name: "Zehrs Pharmacy", category: "Grocery", provinces: ["ON"], storeCount: 40 },
];

async function seedChains() {
  let created = 0;
  let updated = 0;
  for (const chain of CHAIN_CATALOG) {
    const slug = slugify(chain.name);
    const existing = await prisma.pharmacyChain.findFirst({
      where: { OR: [{ slug }, { name: chain.name }] },
    });
    if (existing) {
      await prisma.pharmacyChain.update({
        where: { id: existing.id },
        data: {
          category: chain.category ?? null,
          provinces: chain.provinces ?? [],
          storeCount: chain.storeCount ?? null,
        },
      });
      updated++;
    } else {
      await prisma.pharmacyChain.create({
        data: {
          name: chain.name,
          slug,
          category: chain.category ?? null,
          provinces: chain.provinces ?? [],
          storeCount: chain.storeCount ?? null,
        },
      });
      created++;
    }
  }
  console.log(`[seed] PharmacyChain catalog: ${updated} updated, ${created} created (${CHAIN_CATALOG.length} total).`);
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
