import { useCallback, useEffect, useState } from "react";

/** Seconds between Resend clicks. Matches Supabase's default per-address email rate limit. */
export const RESEND_COOLDOWN_SECONDS = 60;

/** sessionStorage key for the address awaiting confirmation (survives a page refresh). */
export const PENDING_CONFIRMATION_KEY = "shiftstarter.pendingConfirmation";

export interface PendingConfirmation {
  email: string;
  intent?: "worker" | "pharmacy";
}

export function savePendingConfirmation(value: PendingConfirmation): void {
  try {
    sessionStorage.setItem(PENDING_CONFIRMATION_KEY, JSON.stringify(value));
  } catch {
    /* storage unavailable (private mode) — the page falls back to router state */
  }
}

export function readPendingConfirmation(): PendingConfirmation | null {
  try {
    const raw = sessionStorage.getItem(PENDING_CONFIRMATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingConfirmation>;
    if (typeof parsed.email !== "string" || !parsed.email) return null;
    const intent =
      parsed.intent === "worker" || parsed.intent === "pharmacy" ? parsed.intent : undefined;
    return { email: parsed.email, intent };
  } catch {
    return null;
  }
}

export function clearPendingConfirmation(): void {
  try {
    sessionStorage.removeItem(PENDING_CONFIRMATION_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Recognise Supabase's "email not confirmed" sign-in error. Checks the stable
 * `code` first and falls back to the message for older auth servers.
 */
export function isEmailNotConfirmedError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const { code, message } = err as { code?: unknown; message?: unknown };
  return (
    code === "email_not_confirmed" ||
    (typeof message === "string" && /email not confirmed/i.test(message))
  );
}

/** Plain-words message for a failed resend (rate limit is the common case). */
export function resendErrorMessage(err: unknown): string {
  const { code, status } = (err ?? {}) as { code?: unknown; status?: unknown };
  if (code === "over_email_send_rate_limit" || status === 429) {
    return "Too many emails sent. Please wait a minute and try again.";
  }
  return "We couldn't resend the email. Please try again in a moment.";
}

/** A countdown in whole seconds. `start()` restarts it; `remaining` is 0 when ready. */
export function useCooldown(initialSeconds = 0) {
  const [remaining, setRemaining] = useState(initialSeconds);

  useEffect(() => {
    if (remaining <= 0) return;
    const id = window.setTimeout(() => setRemaining((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [remaining]);

  const start = useCallback((seconds = RESEND_COOLDOWN_SECONDS) => setRemaining(seconds), []);
  return { remaining, start };
}
