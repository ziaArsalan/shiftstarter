import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { FormField } from "../../components/FormField";
import { Input } from "../../components/Input";
import { PasswordInput } from "../../components/PasswordInput";
import { ACCEPT_INVITE_PATH, readPendingInvite } from "./pendingInvite";
import { useAuth } from "./AuthContext";
import { dashboardPathFor } from "./guards";
import { loginSchema, type LoginForm } from "./auth.schemas";
import { ResendConfirmation } from "./ResendConfirmation";
import { clearPendingConfirmation, isEmailNotConfirmedError } from "./emailConfirmation";

interface LoginPageProps {
  /** Show the "No account? Create one" sign-up link. Defaults to true (client/org).
   *  The super-admin portal passes false — ADR-014: login only, no sign-up. */
  showSignupLink?: boolean;
}

export function LoginPage({ showSignupLink = true }: LoginPageProps = {}) {
  const { session, me: currentMe, initializing, signIn, refreshMe } = useAuth();
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  /** Set when Supabase refuses sign-in because this address hasn't been confirmed yet. */
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  // Signed in with an organization invitation waiting: finish accepting it first.
  if (!initializing && session && readPendingInvite()) {
    return <Navigate to={ACCEPT_INVITE_PATH} replace />;
  }
  // Already logged in and provisioned: go straight to the dashboard.
  if (!initializing && session && currentMe?.capabilities.provisioned) {
    return <Navigate to={dashboardPathFor(currentMe.capabilities)} replace />;
  }

  async function onSubmit(values: LoginForm) {
    setFormError(null);
    setUnconfirmedEmail(null);
    try {
      await signIn(values.email, values.password);
      clearPendingConfirmation();
      if (readPendingInvite()) {
        navigate(ACCEPT_INVITE_PATH, { replace: true });
        return;
      }
      const me = await refreshMe();
      // If /auth/me failed, RequireAuth on the destination shows a retry state.
      navigate(me ? dashboardPathFor(me.capabilities) : "/onboarding", { replace: true });
    } catch (err) {
      if (isEmailNotConfirmedError(err)) {
        setUnconfirmedEmail(values.email);
        return;
      }
      setFormError(
        err instanceof Error ? err.message : "Unable to log in. Please check your details.",
      );
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-muted px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-6 flex justify-center">
          <img src="/shiftstarter-logo.png" alt="ShiftStarter" className="h-10 w-auto" />
        </Link>
        <Card>
          <h1 className="mb-6 text-center text-2xl font-bold text-brand-navy">Welcome back</h1>
          {formError && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
            >
              {formError}
            </div>
          )}
          {unconfirmedEmail && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900"
            >
              <p className="font-semibold">Please confirm your email to continue.</p>
              <p className="mt-1 break-all">
                We sent a confirmation link to <span className="font-semibold">{unconfirmedEmail}</span>.
                Open it, then log in again.
              </p>
              <ResendConfirmation email={unconfirmedEmail} className="mt-3" />
            </div>
          )}
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <FormField label="Email" htmlFor="email" error={errors.email?.message}>
              <Input id="email" type="email" autoComplete="email" {...register("email")} />
            </FormField>
            <FormField label="Password" htmlFor="password" error={errors.password?.message}>
              <PasswordInput id="password" autoComplete="current-password" {...register("password")} />
            </FormField>
            <div className="text-right">
              <Link to="/forgot-password" className="text-xs font-semibold text-brand-blue hover:underline">
                Forgot password?
              </Link>
            </div>
            <Button type="submit" className="w-full" loading={isSubmitting}>
              Log in
            </Button>
          </form>
          {showSignupLink && (
            <p className="mt-4 text-center text-sm text-slate-600">
              No account?{" "}
              <Link to="/register" className="font-semibold text-brand-blue hover:underline">
                Create one
              </Link>
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
