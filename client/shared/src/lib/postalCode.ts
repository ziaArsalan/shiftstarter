export const POSTAL_CODE_ERROR = "Enter a valid Canadian postal code, like M5V 3L9.";

/** Same rule as the server (server/src/lib/geo.ts): a full code, or its first three characters. */
export function isPostalCode(value: string): boolean {
  return /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z](\d[A-Z]\d)?$/.test(value.toUpperCase().replace(/[\s-]+/g, ""));
}
