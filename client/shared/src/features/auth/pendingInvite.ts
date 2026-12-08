/**
 * An organization invitation the visitor opened but has not accepted yet. The
 * token is kept so signing in, registering, or confirming an email (which
 * opens a new tab — hence localStorage, not sessionStorage) can return to the
 * acceptance page. It is cleared as soon as the invitation is accepted or
 * turns out to be unusable, and ignored after a day.
 */
const KEY = "shiftstarter.pendingInvite";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** Route of the acceptance page in client/org. */
export const ACCEPT_INVITE_PATH = "/invite/accept";

export function savePendingInvite(token: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ token, savedAt: Date.now() }));
  } catch {
    /* storage unavailable (private mode) — the emailed link still works */
  }
}

export function readPendingInvite(): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: unknown; savedAt?: unknown };
    if (typeof parsed.token !== "string" || !parsed.token) return null;
    if (typeof parsed.savedAt !== "number" || Date.now() - parsed.savedAt > MAX_AGE_MS) {
      localStorage.removeItem(KEY);
      return null;
    }
    return parsed.token;
  } catch {
    return null;
  }
}

export function clearPendingInvite(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
