/**
 * Runtime config from EXPO_PUBLIC_* variables. Expo inlines these at bundle
 * time only when read statically as `process.env.EXPO_PUBLIC_X` (no
 * destructuring, no bracket access), so each one is read exactly that way.
 */

const DEFAULT_API_URL = "http://localhost:4000/api/v1";
const DEFAULT_WEB_URL = "https://shiftstarter.ca";

/** Every API route is mounted under this prefix (server/src/app.ts). */
const API_PREFIX = "/api/v1";

/**
 * Accepts either the host root ("http://192.168.1.20:4000") or the full API
 * base ("http://192.168.1.20:4000/api/v1", with or without a trailing slash)
 * and always returns the API base without a trailing slash.
 */
export function normalizeApiBase(raw: string | undefined): string {
  let base = (raw ?? "").trim() || DEFAULT_API_URL;
  base = base.replace(/\/+$/, "");
  if (!base.endsWith(API_PREFIX)) base = `${base}${API_PREFIX}`;
  return base;
}

export const API_BASE_URL = normalizeApiBase(process.env.EXPO_PUBLIC_API_URL);

/**
 * The web app. Email-confirmation and password-reset links open here (a
 * mobile deep link is not in M3), and pharmacy accounts are sent here.
 */
export const WEB_URL = ((process.env.EXPO_PUBLIC_WEB_URL ?? "").trim() || DEFAULT_WEB_URL).replace(/\/+$/, "");
