import type { PrismaClient } from "@prisma/client";

/**
 * Pharmacy chain catalog. Categories and provinces come from Bobby's list
 * (client-feedbacks/M3, "Canadian pharmacy chains", Dec 20 2026, section 4).
 * storeCount is approximate: it only orders the "Popular in" list and is never
 * shown. Buying groups are searchable but not part of the browse categories.
 */
const CHAIN_CATALOG: ReadonlyArray<{ name: string; category: string; provinces: string[]; storeCount?: number }> = [
  { name: "Accès pharma", category: "Grocery & mass", provinces: ["QC"], storeCount: 40 },
  { name: "Allied Pharmacists Inc.", category: "Buying group", provinces: ["ON"] },
  { name: "Apple Drugs", category: "Independent banner", provinces: ["BC", "AB", "SK", "MB"], storeCount: 10 },
  { name: "Atlantic Superstore", category: "Grocery & mass", provinces: ["NB", "NS", "PE", "NL"], storeCount: 60 },
  { name: "Bayshore Specialty Rx", category: "LTC & specialty", provinces: ["BC", "AB", "SK", "MB", "ON", "QC", "NB", "NS", "PE", "NL"] },
  { name: "BioScript Pharmacy", category: "LTC & specialty", provinces: ["BC", "AB", "SK", "MB", "ON", "QC", "NB", "NS", "NL"], storeCount: 50 },
  { name: "Brunet", category: "Drugstore", provinces: ["QC"], storeCount: 200 },
  { name: "Calgary Co-op Pharmacy", category: "Grocery & mass", provinces: ["AB"], storeCount: 25 },
  { name: "Care & Cure", category: "Independent banner", provinces: ["ON"] },
  { name: "Care Pharmacies", category: "Independent banner", provinces: ["ON", "AB", "BC", "SK", "MB", "NB", "NS"] },
  { name: "CareRx", category: "LTC & specialty", provinces: ["BC", "AB", "ON", "QC"], storeCount: 150 },
  { name: "Central Drugs", category: "Independent banner", provinces: ["BC"] },
  { name: "Choices Markets", category: "Grocery & mass", provinces: ["BC"], storeCount: 10 },
  { name: "Co-op Pharmacy (Federated Co-operatives)", category: "Grocery & mass", provinces: ["BC", "AB", "SK", "MB", "ON", "NT"], storeCount: 180 },
  { name: "Costco Pharmacy", category: "Grocery & mass", provinces: ["BC", "AB", "SK", "MB", "ON", "QC", "NB", "NS", "NL"], storeCount: 100 },
  { name: "Dominion", category: "Grocery & mass", provinces: ["NL"], storeCount: 30 },
  { name: "DRUGStore Pharmacy", category: "Grocery & mass", provinces: ["NB", "NS", "PE", "NL", "ON"] },
  { name: "Extra Foods", category: "Grocery & mass", provinces: ["BC", "AB", "SK", "MB", "ON"], storeCount: 40 },
  { name: "Familiprix", category: "Independent banner", provinces: ["QC", "NB"], storeCount: 400 },
  { name: "Food Basics Pharmacy", category: "Grocery & mass", provinces: ["ON"], storeCount: 100 },
  { name: "Foodland", category: "Grocery & mass", provinces: ["ON", "NB", "NS", "PE", "NL"], storeCount: 120 },
  { name: "Fortinos", category: "Grocery & mass", provinces: ["ON"], storeCount: 25 },
  { name: "FreshCo Pharmacy", category: "Grocery & mass", provinces: ["BC", "AB", "SK", "MB", "ON"], storeCount: 90 },
  { name: "Guardian", category: "Independent banner", provinces: ["BC", "AB", "SK", "MB", "ON", "NB", "NS", "PE", "NL", "YT"], storeCount: 350 },
  { name: "Herbie's Drug Warehouse", category: "Independent banner", provinces: ["ON"], storeCount: 5 },
  { name: "Hooper's Pharmacy", category: "Independent banner", provinces: ["ON"], storeCount: 15 },
  { name: "I.D.A.", category: "Independent banner", provinces: ["BC", "AB", "SK", "MB", "ON", "NB", "NS", "PE", "NL"], storeCount: 800 },
  { name: "IGA Pharmacy", category: "Grocery & mass", provinces: ["QC", "AB", "SK", "MB", "NB", "NS"], storeCount: 260 },
  { name: "Jean Coutu", category: "Drugstore", provinces: ["QC", "NB", "ON"], storeCount: 420 },
  { name: "Lawtons Drugs", category: "Drugstore", provinces: ["NB", "NS", "PE", "NL"], storeCount: 80 },
  { name: "Loblaws Pharmacy", category: "Grocery & mass", provinces: ["ON", "BC"], storeCount: 300 },
  { name: "London Drugs", category: "Drugstore", provinces: ["BC", "AB", "SK", "MB"], storeCount: 80 },
  { name: "Longo's Pharmacy", category: "Grocery & mass", provinces: ["ON"], storeCount: 40 },
  { name: "Macdonald's Prescriptions", category: "Independent banner", provinces: ["BC"], storeCount: 10 },
  { name: "Main Drug Mart", category: "Independent banner", provinces: ["ON"], storeCount: 25 },
  { name: "MarketPlace IGA Pharmacy", category: "Grocery & mass", provinces: ["BC"] },
  { name: "Maxi Pharmacy", category: "Grocery & mass", provinces: ["QC"], storeCount: 150 },
  { name: "Medicine Shoppe Pharmacy", category: "Independent banner", provinces: ["BC", "AB", "SK", "MB", "ON", "QC", "NB", "NS", "PE", "NL"], storeCount: 200 },
  { name: "MediSystem Pharmacy", category: "LTC & specialty", provinces: ["BC", "AB", "ON"] },
  { name: "Metro Pharmacy", category: "Grocery & mass", provinces: ["ON", "QC"], storeCount: 250 },
  { name: "mettra Pharmacy", category: "Independent banner", provinces: ["BC", "AB", "SK", "MB"] },
  { name: "Mint Health + Drugs", category: "Independent banner", provinces: ["AB"], storeCount: 30 },
  { name: "Murphy's Pharmacies", category: "Independent banner", provinces: ["PE"], storeCount: 15 },
  { name: "Neighbourly Pharmacy", category: "Independent banner", provinces: ["BC", "AB", "SK", "MB", "ON", "NB", "NS", "YT"], storeCount: 300 },
  { name: "No Frills Pharmacy", category: "Grocery & mass", provinces: ["BC", "AB", "SK", "MB", "ON", "NB", "NS", "PE", "NL"], storeCount: 200 },
  { name: "Northern / NorthMart Pharmacy", category: "Drugstore", provinces: ["MB", "SK", "ON", "QC", "NL", "NT", "NU"], storeCount: 40 },
  { name: "OnPharm-United", category: "Buying group", provinces: ["ON", "BC", "NS"] },
  { name: "Peoples Pharmacy", category: "Independent banner", provinces: ["BC", "AB", "ON", "MB"], storeCount: 50 },
  { name: "PharmaChoice", category: "Independent banner", provinces: ["BC", "AB", "SK", "MB", "ON", "QC", "NB", "NS", "PE", "NL", "YT", "NT"], storeCount: 900 },
  { name: "Pharmaprix", category: "Drugstore", provinces: ["QC"], storeCount: 200 },
  { name: "Pharmasave", category: "Independent banner", provinces: ["BC", "AB", "SK", "MB", "ON", "NB", "NS", "PE", "NL", "YT"], storeCount: 650 },
  { name: "PriceSmart Foods Pharmacy", category: "Grocery & mass", provinces: ["BC"], storeCount: 10 },
  { name: "Provigo Pharmacy", category: "Grocery & mass", provinces: ["QC"], storeCount: 70 },
  { name: "Proxim", category: "Independent banner", provinces: ["QC"], storeCount: 300 },
  { name: "Pure Integrative Pharmacy", category: "Independent banner", provinces: ["BC"], storeCount: 5 },
  { name: "Quality Foods Pharmacy", category: "Grocery & mass", provinces: ["BC"], storeCount: 10 },
  { name: "Real Canadian Superstore", category: "Grocery & mass", provinces: ["BC", "AB", "SK", "MB", "ON"], storeCount: 100 },
  { name: "Remedy'sRx", category: "Independent banner", provinces: ["BC", "AB", "SK", "MB", "ON", "NB", "NS", "PE", "NL"], storeCount: 600 },
  { name: "Rexall", category: "Drugstore", provinces: ["BC", "AB", "SK", "MB", "ON", "NT"], storeCount: 400 },
  { name: "Rubicon Pharmacies", category: "Independent banner", provinces: ["BC", "AB", "SK", "MB"], storeCount: 35 },
  { name: "Rx Drug Mart", category: "Independent banner", provinces: ["NL", "NB", "NS"], storeCount: 50 },
  { name: "Rx HealthMed", category: "Independent banner", provinces: ["ON"] },
  { name: "Rxellence", category: "Independent banner", provinces: ["BC", "AB", "SK", "MB"] },
  { name: "Safeway Pharmacy", category: "Grocery & mass", provinces: ["BC", "AB", "SK", "MB", "ON"], storeCount: 180 },
  { name: "Save-On-Foods Pharmacy", category: "Grocery & mass", provinces: ["BC", "AB", "SK", "MB", "YT"], storeCount: 180 },
  { name: "SE Health Pharmacy", category: "LTC & specialty", provinces: ["ON", "BC", "AB", "MB", "QC", "NB", "NS"] },
  { name: "Shoppers Drug Mart", category: "Drugstore", provinces: ["BC", "AB", "SK", "MB", "ON", "NB", "NS", "PE", "NL", "YT", "NT"], storeCount: 1300 },
  { name: "Shoppers Simply Pharmacy", category: "Drugstore", provinces: ["BC", "AB", "SK", "MB", "ON", "NB", "NS", "PE", "NL"], storeCount: 50 },
  { name: "Sobeys Pharmacy", category: "Grocery & mass", provinces: ["BC", "AB", "SK", "MB", "ON", "QC", "NB", "NS", "PE", "NL"], storeCount: 200 },
  { name: "Super C Pharmacy", category: "Grocery & mass", provinces: ["QC"], storeCount: 90 },
  { name: "T&T Supermarket Pharmacy", category: "Grocery & mass", provinces: ["BC", "AB", "ON", "QC"], storeCount: 30 },
  { name: "Thrifty Foods Pharmacy", category: "Grocery & mass", provinces: ["BC"], storeCount: 25 },
  { name: "Total Health Pharmacy", category: "Independent banner", provinces: ["ON"], storeCount: 20 },
  { name: "Uniprix", category: "Independent banner", provinces: ["QC"], storeCount: 350 },
  { name: "Urban Fare Pharmacy", category: "Grocery & mass", provinces: ["BC", "AB"], storeCount: 5 },
  { name: "Valu Lots Pharmacy", category: "Grocery & mass", provinces: ["MB", "SK"] },
  { name: "Valu-mart Pharmacy", category: "Grocery & mass", provinces: ["ON", "NB", "NS", "PE", "NL"], storeCount: 60 },
  { name: "Value Drug Mart", category: "Independent banner", provinces: ["BC", "AB", "ON"], storeCount: 40 },
  { name: "Walmart Pharmacy", category: "Grocery & mass", provinces: ["BC", "AB", "SK", "MB", "ON", "NB", "NS", "PE", "NL"], storeCount: 400 },
  { name: "Wholehealth Pharmacy Partners", category: "Independent banner", provinces: ["BC", "AB", "SK", "MB", "ON", "NB", "NS", "PE"], storeCount: 100 },
  { name: "Wholesale Club Pharmacy", category: "Grocery & mass", provinces: ["BC", "AB", "SK", "MB", "ON", "QC", "NB", "NS", "NL"] },
  { name: "Your Independent Grocer Pharmacy", category: "Grocery & mass", provinces: ["BC", "AB", "SK", "MB", "ON", "NB", "NS", "PE", "NL"], storeCount: 100 },
  { name: "Zehrs Pharmacy", category: "Grocery & mass", provinces: ["ON"], storeCount: 40 },
];

function slugify(name: string) {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

/** Safe to re-run: updates category, provinces and size, and adds missing chains. */
export async function seedChains(prisma: PrismaClient) {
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
          category: chain.category,
          provinces: chain.provinces,
          storeCount: chain.storeCount ?? null,
        },
      });
      updated++;
    } else {
      await prisma.pharmacyChain.create({
        data: {
          name: chain.name,
          slug,
          category: chain.category,
          provinces: chain.provinces,
          storeCount: chain.storeCount ?? null,
        },
      });
      created++;
    }
  }
  console.log(`[seed] PharmacyChain catalog: ${updated} updated, ${created} created (${CHAIN_CATALOG.length} total).`);
}
