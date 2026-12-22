import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function slugify(name: string) {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

const CHAINS: { name: string; category?: string; provinces?: string[]; storeCount?: number }[] = [
  { name: "Accès pharma", category: "Banner", provinces: ["QC"], storeCount: 40 },
  { name: "Allied Pharmacists Inc.", category: "Independent Network" },
  { name: "Apple Drugs", category: "Banner", provinces: ["AB", "BC"], storeCount: 10 },
  { name: "Atlantic Superstore", category: "Grocery", provinces: ["NB", "NL", "NS", "PE"], storeCount: 60 },
  { name: "Bayshore Specialty Rx", category: "Specialty" },
  { name: "BioScript Pharmacy", category: "Specialty", storeCount: 50 },
  { name: "Brunet", category: "Banner", provinces: ["QC"], storeCount: 200 },
  { name: "IGA Pharmacy", category: "Grocery", provinces: ["QC", "BC", "AB"], storeCount: 260 },
  { name: "Jean Coutu", category: "Banner", provinces: ["QC", "NB", "ON"], storeCount: 420 },
  { name: "Lawtons Drugs", category: "Banner", provinces: ["NS", "NB", "NL", "PE"], storeCount: 80 },
  { name: "Loblaws Pharmacy", category: "Grocery", provinces: ["ON", "QC", "AB", "BC", "MB", "SK", "NB", "NS", "NL", "PE"], storeCount: 300 },
  { name: "London Drugs", category: "Retail", provinces: ["BC", "AB", "SK", "MB"], storeCount: 80 },
  { name: "Longo's Pharmacy", category: "Grocery", provinces: ["ON"], storeCount: 40 },
  { name: "Macdonald's Prescriptions", category: "Independent Network", provinces: ["BC"], storeCount: 10 },
  { name: "Main Drug Mart", category: "Banner", provinces: ["ON"], storeCount: 25 },
  { name: "Calgary Co-op Pharmacy", category: "Co-op", provinces: ["AB"], storeCount: 25 },
  { name: "MarketPlace IGA Pharmacy", category: "Grocery", provinces: ["QC"] },
  { name: "Care & Cure", category: "Independent Network" },
  { name: "Care Pharmacies", category: "Independent Network" },
  { name: "CareRx", category: "Long-Term Care", storeCount: 150 },
  { name: "Central Drugs", category: "Independent Network" },
  { name: "Maxi Pharmacy", category: "Grocery", provinces: ["QC", "ON"], storeCount: 150 },
  { name: "Medicine Shoppe Pharmacy", category: "Banner", provinces: ["AB", "BC", "SK", "MB", "ON", "QC"], storeCount: 200 },
  { name: "MediSystem Pharmacy", category: "Long-Term Care" },
  { name: "Metro Pharmacy", category: "Grocery", provinces: ["ON", "QC"], storeCount: 250 },
  { name: "Choices Markets", category: "Grocery", provinces: ["BC"], storeCount: 10 },
  { name: "Co-op Pharmacy (Federated Co-operatives)", category: "Co-op", provinces: ["AB", "SK", "MB", "BC"], storeCount: 180 },
  { name: "mettra Pharmacy", category: "Independent Network" },
  { name: "Mint Health + Drugs", category: "Banner", provinces: ["AB", "BC"], storeCount: 30 },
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

async function main() {
  console.log(`Seeding ${CHAINS.length} pharmacy chains...`);

  let created = 0;
  let skipped = 0;

  for (const chain of CHAINS) {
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
      skipped++;
      continue;
    }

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

  console.log(`Done: ${created} created, ${skipped} updated.`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
