import type { PharmacyChain } from "@shared/lib/types";

/** Browse groups, in display order. Buying groups are found by search only. */
export const CHAIN_CATEGORIES = [
  { id: "Drugstore", label: "Drugstore chains" },
  { id: "Grocery & mass", label: "Grocery & mass" },
  { id: "Independent banner", label: "Independent banners" },
  { id: "LTC & specialty", label: "LTC & specialty" },
] as const;

export const MIN_SEARCH_LENGTH = 2;

/** "Accès" matches "acces", and "Longo's" or "I.D.A." match without punctuation. */
export function searchKey(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’.]/g, "")
    .trim();
}

export function searchChains(chains: PharmacyChain[], search: string, limit = 20): PharmacyChain[] {
  const q = searchKey(search);
  if (q.length < MIN_SEARCH_LENGTH) return [];
  return chains.filter((c) => searchKey(c.name).includes(q)).slice(0, limit);
}

/** Chains with no provinces recorded (added by an admin) show everywhere. */
export function groupByCategory(chains: PharmacyChain[], province: string | null) {
  const local = chains.filter((c) => !province || c.provinces.length === 0 || c.provinces.includes(province));
  const known = new Set<string>([...CHAIN_CATEGORIES.map((c) => c.id), "Buying group"]);
  return [
    ...CHAIN_CATEGORIES.map((g) => ({ ...g, chains: local.filter((c) => c.category === g.id) })),
    { id: "OTHER", label: "More chains", chains: local.filter((c) => !c.category || !known.has(c.category)) },
  ].filter((g) => g.chains.length > 0);
}
