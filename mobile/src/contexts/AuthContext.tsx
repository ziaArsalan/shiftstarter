import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { api } from "../lib/api";
import { clearCache } from "../lib/cache";
import { WEB_URL } from "../lib/config";
import type { WorkerRole } from "../lib/marketplace";

/**
 * Auth state for the worker app.
 *
 * Sign-in / sign-up / reset happen against Supabase. The app-side identity
 * comes from `GET /auth/me` (never a made-up `role`): the server returns
 * `capabilities.{provisioned,isWorker,isOrgOwner,isOrgManager,isSuperAdmin}`.
 * Provisioning a worker is `POST /auth/bootstrap` with `intent: "worker"`.
 */

/** Shape of GET /auth/me and POST /auth/bootstrap (server/src/modules/auth/auth.service.ts). */
export interface MeResponse {
  profile: {
    id: string;
    email: string;
    fullName: string | null;
    phone: string | null;
    avatarUrl: string | null;
    platformRole: "USER" | "SUPER_ADMIN";
    status: string;
    createdAt: string;
  } | null;
  worker: {
    id: string;
    profileId: string;
    workerRole: WorkerRole;
    postalCode: string | null;
    city: string | null;
    state: string | null;
    /** Only VERIFIED workers may apply (server enum RegistrationStatus). */
    registrationStatus: string;
    knownSoftware?: string[];
  } | null;
  organizations: Array<{
    membershipId: string;
    role: "OWNER" | "MANAGER";
    status: string;
    organization: { id: string; name: string };
  }>;
  capabilities: {
    provisioned: boolean;
    isSuperAdmin: boolean;
    isWorker: boolean;
    isOrgOwner: boolean;
    isOrgManager: boolean;
  };
}

/**
 * Where the gate sends a signed-in user:
 * - "worker": the (worker) tabs.
 * - "org": pharmacy owner/manager or super admin — the web app, never (employer).
 * - "unprovisioned": no Profile / no worker or org record yet — finish worker sign-up.
 */
export type AccountKind = "worker" | "org" | "unprovisioned";

export function accountKindOf(me: MeResponse | null): AccountKind | null {
  if (!me) return null;
  const c = me.capabilities;
  if (c.isOrgOwner || c.isOrgManager || c.isSuperAdmin) return "org";
  if (c.provisioned && c.isWorker) return "worker";
  return "unprovisioned";
}

/** Sign-up choices kept in Supabase user_metadata so they survive email confirmation (same keys as the web). */
export interface SignUpMetadata {
  intent: "worker";
  fullName?: string;
  workerRole?: WorkerRole;
}

export interface WorkerBootstrapPayload {
  fullName?: string;
  phone?: string;
  workerRole: WorkerRole;
}

interface AuthState {
  session: Session | null;
  user: User | null;
  me: MeResponse | null;
  /** True when the last /auth/me call failed (server/network), as opposed to "not provisioned". */
  meError: boolean;
  loading: boolean;
}

interface AuthContextValue extends AuthState {
  kind: AccountKind | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    email: string,
    password: string,
    metadata: SignUpMetadata,
  ) => Promise<{ needsEmailConfirmation: boolean }>;
  resendConfirmation: (email: string) => Promise<void>;
  bootstrapWorker: (payload: WorkerBootstrapPayload) => Promise<MeResponse>;
  resetPassword: (email: string) => Promise<void>;
  refreshMe: () => Promise<MeResponse | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// The confirmation link opens the web app's onboarding (no mobile deep link in M3);
// it finishes provisioning from the user_metadata intent, exactly as for a web sign-up.
const EMAIL_REDIRECT_TO = `${WEB_URL}/onboarding`;
const RESET_REDIRECT_TO = `${WEB_URL}/reset-password`;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({
    session: null,
    user: null,
    me: null,
    meError: false,
    loading: true,
  });
  const loadedForUser = useRef<string | null>(null);
  // Each /auth/me or /auth/bootstrap gets a sequence number; only the newest
  // result is applied, so a slow /auth/me can't overwrite a fresh bootstrap.
  const seq = useRef(0);

  const fetchMe = useCallback(async (): Promise<MeResponse | null> => {
    const mine = ++seq.current;
    try {
      const data = await api<MeResponse>("/auth/me");
      if (mine === seq.current) setState((s) => ({ ...s, me: data, meError: false, loading: false }));
      return data;
    } catch {
      // Keep any previously loaded `me`; flag the failure so the gate can offer a
      // retry instead of treating the user as unprovisioned.
      if (mine === seq.current) setState((s) => ({ ...s, meError: true, loading: false }));
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;

    function handleSession(session: Session | null) {
      if (!active) return;
      const userId = session?.user.id ?? null;
      if (!userId) {
        loadedForUser.current = null;
        seq.current++;
        setState({ session: null, user: null, me: null, meError: false, loading: false });
        return;
      }
      if (userId === loadedForUser.current) {
        // Token refresh etc. — same user, keep `me`.
        setState((s) => ({ ...s, session, user: session!.user }));
        return;
      }
      loadedForUser.current = userId;
      setState({ session, user: session!.user, me: null, meError: false, loading: true });
      // Deferred: calling other supabase-js methods (api() reads the session)
      // from inside onAuthStateChange can deadlock the auth client.
      setTimeout(() => {
        if (active) void fetchMe();
      }, 0);
    }

    supabase.auth.getSession().then(({ data }) => handleSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => handleSession(session));

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [fetchMe]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
  }, []);

  const signUp = useCallback(async (email: string, password: string, metadata: SignUpMetadata) => {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: metadata, emailRedirectTo: EMAIL_REDIRECT_TO },
    });
    if (error) throw error;
    // No session => the project requires email confirmation (follows the Supabase setting live).
    return { needsEmailConfirmation: !data.session };
  }, []);

  const resendConfirmation = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim(),
      options: { emailRedirectTo: EMAIL_REDIRECT_TO },
    });
    if (error) throw error;
  }, []);

  const bootstrapWorker = useCallback(async (payload: WorkerBootstrapPayload) => {
    const mine = ++seq.current;
    // Blank optional strings are dropped (the API treats "" as absent anyway).
    const body = {
      intent: "worker" as const,
      workerRole: payload.workerRole,
      ...(payload.fullName?.trim() ? { fullName: payload.fullName.trim() } : {}),
      ...(payload.phone?.trim() ? { phone: payload.phone.trim() } : {}),
    };
    const data = await api<MeResponse>("/auth/bootstrap", { method: "POST", body });
    if (mine === seq.current) setState((s) => ({ ...s, me: data, meError: false, loading: false }));
    return data;
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: RESET_REDIRECT_TO,
    });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    await clearCache();
    await supabase.auth.signOut();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      kind: accountKindOf(state.me),
      signIn,
      signUp,
      resendConfirmation,
      bootstrapWorker,
      resetPassword,
      refreshMe: fetchMe,
      signOut,
    }),
    [state, signIn, signUp, resendConfirmation, bootstrapWorker, resetPassword, fetchMe, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

// ---------------------------------------------------------------------------
// Email-confirmation helpers (same rules as client/shared emailConfirmation.ts)
// ---------------------------------------------------------------------------

/** Seconds between Resend taps. Matches Supabase's default per-address email rate limit. */
export const RESEND_COOLDOWN_SECONDS = 60;

/** Recognise Supabase's "email not confirmed" sign-in error (stable code first, then message). */
export function isEmailNotConfirmedError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const { code, message } = err as { code?: unknown; message?: unknown };
  return code === "email_not_confirmed" || (typeof message === "string" && /email not confirmed/i.test(message));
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
    const id = setTimeout(() => setRemaining((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [remaining]);
  const start = useCallback((seconds = RESEND_COOLDOWN_SECONDS) => setRemaining(seconds), []);
  return { remaining, start };
}
