import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabase";
import { api, setActiveOrganizationId } from "../../lib/api";
import type { MeResponse, OrgMembershipSummary } from "../../lib/types";

/** Remembers each user's last selected organization in this browser. */
function activeOrgStorageKey(profileId: string) {
  return `shiftstarter.activeOrg.${profileId}`;
}

function readStoredOrgId(profileId: string): string | null {
  try {
    return localStorage.getItem(activeOrgStorageKey(profileId));
  } catch {
    return null;
  }
}

function storeOrgId(profileId: string, organizationId: string) {
  try {
    localStorage.setItem(activeOrgStorageKey(profileId), organizationId);
  } catch {
    /* storage unavailable — the selection lasts for this page load only */
  }
}

/**
 * The organization to act on: the preferred one (or the one remembered for
 * this user) if they are still a member of it, otherwise their first.
 */
function resolveActiveOrgId(me: MeResponse, preferredOrgId?: string): string | null {
  const ids = me.organizations.map((o) => o.organization.id);
  const profileId = me.profile?.id;
  const wanted = preferredOrgId ?? (profileId ? readStoredOrgId(profileId) : null);
  if (wanted && ids.includes(wanted)) return wanted;
  return ids[0] ?? null;
}

export interface BootstrapPayload {
  intent: "worker" | "pharmacy";
  fullName?: string;
  phone?: string;
  workerRole?: string;
  organizationName?: string;
  chainId?: string;
}

/** Sign-up choices persisted in Supabase user_metadata so they survive email confirmation. */
export interface SignUpMetadata {
  /** "invite": signing up to accept an organization invitation (no worker/pharmacy setup). */
  intent?: "worker" | "pharmacy" | "invite";
  fullName?: string;
  workerRole?: string;
  organizationName?: string;
}

interface AuthContextValue {
  session: Session | null;
  me: MeResponse | null;
  /** True when the last /auth/me call failed (server/network), as opposed to "not provisioned". */
  meError: boolean;
  initializing: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    email: string,
    password: string,
    metadata?: SignUpMetadata,
  ) => Promise<{ needsEmailConfirmation: boolean }>;
  /** Re-send the sign-up confirmation email (Supabase rate-limits this per address). */
  resendConfirmation: (email: string) => Promise<void>;
  bootstrap: (payload: BootstrapPayload) => Promise<MeResponse>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  /** Reload /auth/me. Pass an organization id to make it the active one (e.g. one just joined). */
  refreshMe: (preferredOrganizationId?: string) => Promise<MeResponse | null>;
  /**
   * The organization (and the user's role in it) that every /org page and
   * org-scoped API call acts on. Null when the user belongs to none.
   */
  activeOrganization: OrgMembershipSummary | null;
  /** Switch the active organization. Ignored unless the user is a member of it. */
  selectOrganization: (organizationId: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: ReactNode;
  /**
   * Path the email-confirmation link returns to, on this app's own origin, so each
   * environment (localhost, staging, production) gets its own redirect. Defaults to
   * "/onboarding" (client/org), which finishes setup from the sign-up intent saved in
   * user_metadata and then forwards to the dashboard. The origin + path must be listed
   * in Supabase Auth → URL Configuration → Redirect URLs.
   */
  confirmRedirectPath?: string;
}

export function AuthProvider({ children, confirmRedirectPath = "/onboarding" }: AuthProviderProps) {
  const emailRedirectTo = `${window.location.origin}${confirmRedirectPath}`;
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [meError, setMeError] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
  const loadedForUser = useRef<string | null>(null);

  /**
   * Store a fresh /auth/me and settle the active organization with it. The API
   * client gets the id synchronously, before `me` reaches any page, so the
   * first org-scoped request already carries X-Organization-Id.
   */
  const applyMe = useCallback((data: MeResponse, preferredOrgId?: string) => {
    const orgId = resolveActiveOrgId(data, preferredOrgId);
    setActiveOrganizationId(orgId);
    setActiveOrgId(orgId);
    if (orgId && data.profile) storeOrgId(data.profile.id, orgId);
    setMe(data);
  }, []);

  const clearMe = useCallback(() => {
    setActiveOrganizationId(null);
    setActiveOrgId(null);
    setMe(null);
    setMeError(false);
  }, []);

  const fetchMe = useCallback(async (preferredOrgId?: string): Promise<MeResponse | null> => {
    try {
      const data = await api<MeResponse>("/auth/me");
      applyMe(data, typeof preferredOrgId === "string" ? preferredOrgId : undefined);
      setMeError(false);
      return data;
    } catch {
      // Keep any previously loaded `me`; flag the failure so the UI can offer a retry
      // instead of treating the user as unprovisioned.
      setMeError(true);
      return null;
    }
  }, [applyMe]);

  // Track the Supabase session; (re)load /auth/me when the user changes.
  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      if (data.session) {
        loadedForUser.current = data.session.user.id;
        await fetchMe();
      }
      setInitializing(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      const userId = nextSession?.user.id ?? null;
      if (userId && userId !== loadedForUser.current) {
        loadedForUser.current = userId;
        await fetchMe();
      } else if (!userId) {
        loadedForUser.current = null;
        clearMe();
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [fetchMe, clearMe]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);

  const signUp = useCallback(
    async (email: string, password: string, metadata?: SignUpMetadata) => {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          // Sign-up intent rides in user_metadata so it survives the confirmation round-trip;
          // OnboardingPage reads it and calls /auth/bootstrap after the link signs the user in.
          ...(metadata ? { data: metadata } : {}),
          emailRedirectTo,
        },
      });
      if (error) throw error;
      // No session returned => the project requires email confirmation. Decided from the
      // response, not from config, so it follows the Supabase "Confirm email" setting live.
      return { needsEmailConfirmation: !data.session };
    },
    [emailRedirectTo],
  );

  const resendConfirmation = useCallback(
    async (email: string) => {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo },
      });
      if (error) throw error;
    },
    [emailRedirectTo],
  );

  const bootstrap = useCallback(async (payload: BootstrapPayload) => {
    // Hidden form fields (e.g. worker name/role on a pharmacy sign-up) arrive as "";
    // the API treats them as present-but-empty and rejects them, so drop blanks.
    const body = Object.fromEntries(
      Object.entries(payload).filter(([, v]) => !(typeof v === "string" && v.trim() === "")),
    ) as BootstrapPayload;
    const data = await api<MeResponse>("/auth/bootstrap", { method: "POST", body });
    applyMe(data);
    return data;
  }, [applyMe]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    clearMe();
    loadedForUser.current = null;
  }, [clearMe]);

  const activeOrganization = useMemo(
    () =>
      me?.organizations.find((o) => o.organization.id === activeOrgId) ?? me?.organizations[0] ?? null,
    [me, activeOrgId],
  );

  const selectOrganization = useCallback(
    (organizationId: string) => {
      if (!me?.organizations.some((o) => o.organization.id === organizationId)) return;
      setActiveOrganizationId(organizationId);
      setActiveOrgId(organizationId);
      if (me.profile) storeOrgId(me.profile.id, organizationId);
    },
    [me],
  );

  const resetPassword = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      me,
      meError,
      initializing,
      signIn,
      signUp,
      resendConfirmation,
      bootstrap,
      signOut,
      resetPassword,
      updatePassword,
      refreshMe: fetchMe,
      activeOrganization,
      selectOrganization,
    }),
    [
      activeOrganization,
      selectOrganization,
      session,
      me,
      meError,
      initializing,
      signIn,
      signUp,
      resendConfirmation,
      bootstrap,
      signOut,
      resetPassword,
      updatePassword,
      fetchMe,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
