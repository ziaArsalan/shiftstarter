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
import { api } from "../../lib/api";
import type { MeResponse } from "../../lib/types";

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
  intent?: "worker" | "pharmacy";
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
  refreshMe: () => Promise<MeResponse | null>;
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
  const loadedForUser = useRef<string | null>(null);

  const fetchMe = useCallback(async (): Promise<MeResponse | null> => {
    try {
      const data = await api<MeResponse>("/auth/me");
      setMe(data);
      setMeError(false);
      return data;
    } catch {
      // Keep any previously loaded `me`; flag the failure so the UI can offer a retry
      // instead of treating the user as unprovisioned.
      setMeError(true);
      return null;
    }
  }, []);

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
        setMe(null);
        setMeError(false);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [fetchMe]);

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
    setMe(data);
    return data;
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setMe(null);
    setMeError(false);
    loadedForUser.current = null;
  }, []);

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
    }),
    [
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
