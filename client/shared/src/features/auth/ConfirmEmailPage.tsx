import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { ResendConfirmation } from "./ResendConfirmation";
import {
  clearPendingConfirmation,
  readPendingConfirmation,
  type PendingConfirmation,
} from "./emailConfirmation";

/**
 * "Confirm your email" — shown after sign-up when Supabase returns no session
 * (the project's "Confirm email" setting is on). Shows the address used, a Resend
 * button with a cooldown, and a "wrong email? start over" path back to sign-up.
 *
 * The address comes from router state (set by the sign-up page), falling back to
 * sessionStorage so a refresh keeps the screen. With nothing pending, go to login.
 */
export function ConfirmEmailPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const fromState = (location.state as { pending?: PendingConfirmation } | null)?.pending;
  const pending = fromState ?? readPendingConfirmation();

  if (!pending) return <Navigate to="/login" replace />;

  function startOver() {
    clearPendingConfirmation();
    const intent = pending?.intent ? `?intent=${pending.intent}` : "";
    navigate(`/register${intent}`, { replace: true });
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-muted px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-6 flex justify-center">
          <img src="/shiftstarter-logo.png" alt="ShiftStarter" className="h-10 w-auto" />
        </Link>
        <Card>
          <h1 className="mb-2 text-center text-2xl font-bold text-brand-navy">Confirm your email</h1>
          <p className="text-center text-sm text-slate-600">We sent a confirmation link to</p>
          <p className="mb-4 break-all text-center text-base font-semibold text-brand-navy">
            {pending.email}
          </p>
          <p className="mb-6 text-center text-sm text-slate-600">
            Open the link in that email to finish creating your account. You&apos;ll be signed in
            and taken straight to your setup. Can&apos;t find it? Check your spam folder.
          </p>

          <ResendConfirmation email={pending.email} justSent={Boolean(fromState)} />

          <div className="mt-6 space-y-2 text-center text-sm text-slate-600">
            <p>
              Wrong email?{" "}
              <Button type="button" variant="ghost" className="px-1 py-0" onClick={startOver}>
                Start over
              </Button>
            </p>
            <p>
              Already confirmed?{" "}
              <Link
                to="/login"
                onClick={clearPendingConfirmation}
                className="font-semibold text-brand-blue hover:underline"
              >
                Log in
              </Link>
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
