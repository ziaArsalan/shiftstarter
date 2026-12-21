import { useEffect, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { api, ApiError } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { Card } from "@shared/components/Card";
import { FormField } from "@shared/components/FormField";
import { Input } from "@shared/components/Input";
import { PasswordInput } from "@shared/components/PasswordInput";
import { Spinner } from "@shared/components/Spinner";
import { useAuth } from "@shared/features/auth/AuthContext";
import { dashboardPathFor } from "@shared/features/auth/guards";
import { savePendingConfirmation } from "@shared/features/auth/emailConfirmation";
import {
  ACCEPT_INVITE_PATH,
  clearPendingInvite,
  readPendingInvite,
  savePendingInvite,
} from "@shared/features/auth/pendingInvite";
import type { AcceptInvitationResult, InvitationPreview } from "@shared/lib/types";

const ROLE_LABEL = { OWNER: "an owner", MANAGER: "a manager" } as const;

const signUpSchema = z.object({
  fullName: z.string().trim().min(1, "Your name is required").max(200),
  password: z.string().min(8, "Password must be at least 8 characters"),
});
type SignUpForm = z.infer<typeof signUpSchema>;

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-muted px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-6 flex justify-center">
          <img src="/shiftstarter-logo.png" alt="ShiftStarter" className="h-10 w-auto" />
        </Link>
        <Card>{children}</Card>
      </div>
    </div>
  );
}

function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
    >
      {children}
    </div>
  );
}

/**
 * Landing page of the "Accept invitation" button in the invitation email
 * (/invite/accept?token=…). The token is moved out of the address bar into
 * local storage, so it survives signing in, registering and confirming an
 * email. Membership is activated only when the signed-in user — whose email
 * must be the invited address — presses Accept.
 */
export function AcceptInvitePage() {
  const { session, me, initializing, signUp, signOut, refreshMe } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const urlToken = searchParams.get("token");
  const [token] = useState(() => urlToken ?? readPendingInvite());
  const [mode, setMode] = useState<"choose" | "register">("choose");
  const [actionError, setActionError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);

  // Keep the token for the sign-in / sign-up round trip and take it out of the URL.
  useEffect(() => {
    if (!urlToken) return;
    savePendingInvite(urlToken);
    navigate(ACCEPT_INVITE_PATH, { replace: true });
  }, [urlToken, navigate]);

  const lookup = useQuery({
    queryKey: ["invitation-lookup", token],
    enabled: Boolean(token),
    retry: false,
    queryFn: () =>
      api<{ invitation: InvitationPreview }>("/invitations/lookup", { method: "POST", body: { token } }),
  });
  const invitation = lookup.data?.invitation;

  // A link that can never work again should not keep redirecting the user here.
  const lookupFailed = lookup.error instanceof ApiError && lookup.error.status === 404;
  const unusable = lookupFailed || (invitation !== undefined && invitation.state !== "PENDING");
  useEffect(() => {
    if (unusable) clearPendingInvite();
  }, [unusable]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignUpForm>({ resolver: zodResolver(signUpSchema) });

  const signedInEmail = session?.user.email?.toLowerCase() ?? null;
  const home = dashboardPathFor(me?.capabilities);

  async function accept() {
    if (!token || !invitation) return;
    setActionError(null);
    setAccepting(true);
    try {
      const meta = session?.user.user_metadata as { fullName?: unknown } | undefined;
      const result = await api<AcceptInvitationResult>("/invitations/accept", {
        method: "POST",
        body: { token, ...(typeof meta?.fullName === "string" ? { fullName: meta.fullName } : {}) },
      });
      clearPendingInvite();
      // Reload the account with the organization just joined as the active one.
      await refreshMe(result.organization.id);
      navigate("/org", { replace: true });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Unable to accept the invitation. Please try again.");
      void lookup.refetch();
    } finally {
      setAccepting(false);
    }
  }

  async function onSignUp(values: SignUpForm) {
    if (!invitation) return;
    setActionError(null);
    try {
      const { needsEmailConfirmation } = await signUp(invitation.email, values.password, {
        intent: "invite",
        fullName: values.fullName,
      });
      if (needsEmailConfirmation) {
        // The confirmation link signs them in and lands on /onboarding, which
        // sends them back here because the invitation is still pending.
        const pending = { email: invitation.email };
        savePendingConfirmation(pending);
        navigate("/confirm-email", { replace: true, state: { pending } });
      }
      // Otherwise the session is live and this page re-renders with the Accept button.
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to create your account. Please try again.");
    }
  }

  if (!token) {
    return (
      <Shell>
        <h1 className="mb-2 text-center text-2xl font-bold text-brand-navy">Invitation link needed</h1>
        <p className="text-center text-sm text-slate-600">
          Open the &ldquo;Accept invitation&rdquo; button in your invitation email to join an organization.
        </p>
        <p className="mt-4 text-center text-sm">
          <Link to={session ? home : "/login"} className="font-semibold text-brand-blue hover:underline">
            {session ? "Go to your dashboard" : "Log in"}
          </Link>
        </p>
      </Shell>
    );
  }

  if (initializing || lookup.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner />
      </div>
    );
  }

  if (!invitation) {
    return (
      <Shell>
        <h1 className="mb-2 text-center text-2xl font-bold text-brand-navy">
          {lookupFailed ? "This invitation link isn't valid" : "We couldn't load this invitation"}
        </h1>
        <p className="text-center text-sm text-slate-600">
          {lookupFailed
            ? "It may have been replaced by a newer one. Ask the organization owner to send a new invitation."
            : lookup.error instanceof ApiError
              ? lookup.error.message
              : "Something went wrong reaching the server."}
        </p>
        {!lookupFailed && (
          <div className="mt-4 flex justify-center">
            <Button onClick={() => void lookup.refetch()} loading={lookup.isFetching}>
              Try again
            </Button>
          </div>
        )}
      </Shell>
    );
  }

  const orgName = invitation.organization.name;

  if (invitation.state !== "PENDING") {
    const copy = {
      ACCEPTED: {
        title: "This invitation has already been used",
        body: `Log in to open ${orgName}.`,
      },
      EXPIRED: {
        title: "This invitation has expired",
        body: `Ask ${invitation.invitedByName} to send you a new invitation to ${orgName}.`,
      },
      REVOKED: {
        title: "This invitation was cancelled",
        body: `Ask ${invitation.invitedByName} for a new invitation if you still need access to ${orgName}.`,
      },
    }[invitation.state];
    return (
      <Shell>
        <h1 className="mb-2 text-center text-2xl font-bold text-brand-navy">{copy.title}</h1>
        <p className="text-center text-sm text-slate-600">{copy.body}</p>
        <p className="mt-4 text-center text-sm">
          <Link to={session ? home : "/login"} className="font-semibold text-brand-blue hover:underline">
            {session ? "Go to your dashboard" : "Log in"}
          </Link>
        </p>
      </Shell>
    );
  }

  const summary = (
    <>
      <h1 className="mb-2 text-center text-2xl font-bold text-brand-navy">Join {orgName}</h1>
      <p className="mb-6 text-center text-sm text-slate-600">
        {invitation.invitedByName} invited <span className="font-semibold break-all">{invitation.email}</span> to
        join <span className="font-semibold">{orgName}</span> on ShiftStarter as {ROLE_LABEL[invitation.role]}.
      </p>
      {actionError && <ErrorBox>{actionError}</ErrorBox>}
    </>
  );

  // Signed in: accept, or explain why this account can't.
  if (session) {
    if (signedInEmail !== invitation.email) {
      return (
        <Shell>
          {summary}
          <div
            role="alert"
            className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900"
          >
            You&apos;re signed in as <span className="font-semibold break-all">{session.user.email}</span>. Log
            out and sign in with <span className="font-semibold break-all">{invitation.email}</span> to accept.
          </div>
          <Button className="w-full" variant="secondary" onClick={() => void signOut()}>
            Log out
          </Button>
          <p className="mt-4 text-center text-sm">
            <button
              type="button"
              className="font-semibold text-brand-blue hover:underline"
              onClick={() => {
                clearPendingInvite();
                navigate(home, { replace: true });
              }}
            >
              Not now — go to my dashboard
            </button>
          </p>
        </Shell>
      );
    }
    return (
      <Shell>
        {summary}
        <Button className="w-full" onClick={() => void accept()} loading={accepting}>
          Accept invitation
        </Button>
        <p className="mt-4 text-center text-xs text-slate-500">
          You&apos;ll be added to {orgName} when you accept. Signed in as {session.user.email}.
        </p>
      </Shell>
    );
  }

  // Signed out: log in with the invited address, or create an account for it.
  if (mode === "register") {
    return (
      <Shell>
        {summary}
        <form onSubmit={handleSubmit(onSignUp)} className="space-y-4" noValidate>
          <FormField label="Email" htmlFor="inviteEmail" hint="The invitation is for this address.">
            <Input id="inviteEmail" type="email" value={invitation.email} readOnly disabled />
          </FormField>
          <FormField label="Full name" htmlFor="fullName" error={errors.fullName?.message}>
            <Input id="fullName" autoComplete="name" {...register("fullName")} />
          </FormField>
          <FormField
            label="Password"
            htmlFor="password"
            error={errors.password?.message}
            hint="At least 8 characters."
          >
            <PasswordInput id="password" autoComplete="new-password" {...register("password")} />
          </FormField>
          <Button type="submit" className="w-full" loading={isSubmitting}>
            Create account
          </Button>
        </form>
        <p className="mt-4 text-center text-sm text-slate-600">
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-brand-blue hover:underline">
            Log in
          </Link>
        </p>
      </Shell>
    );
  }

  return (
    <Shell>
      {summary}
      <div className="space-y-3">
        <Button className="w-full" onClick={() => navigate("/login")}>
          Log in to accept
        </Button>
        <Button className="w-full" variant="secondary" onClick={() => setMode("register")}>
          Create an account
        </Button>
      </div>
      <p className="mt-4 text-center text-xs text-slate-500">
        Use {invitation.email}. You&apos;ll come back here to accept after signing in.
      </p>
    </Shell>
  );
}
