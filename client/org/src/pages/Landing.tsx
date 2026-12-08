import { Link } from "react-router-dom";
import { useAuth } from "@shared/features/auth/AuthContext";
import { dashboardPathFor } from "@shared/features/auth/guards";
import { Button } from "@shared/components/Button";

export function Landing() {
  const { session, me } = useAuth();

  return (
    <div className="min-h-screen bg-surface">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5">
        <img src="/shiftstarter-logo.png" alt="ShiftStarter" className="h-10 w-auto" />
        <nav className="flex items-center gap-3">
          {session ? (
            <Link to={dashboardPathFor(me?.capabilities)}>
              <Button>Go to dashboard</Button>
            </Link>
          ) : (
            <>
              <Link to="/login" className="text-sm font-semibold text-brand-navy hover:text-brand-blue">
                Log in
              </Link>
              <Link to="/register">
                <Button>Get started</Button>
              </Link>
            </>
          )}
        </nav>
      </header>

      <section className="mx-auto max-w-4xl px-4 py-20 text-center">
        <span className="inline-block rounded-full bg-surface-muted px-4 py-1 text-sm font-semibold text-brand-blue">
          Pharmacy staffing, started fast
        </span>
        <h1 className="mt-6 text-4xl font-bold tracking-tight text-brand-navy sm:text-5xl">
          Get your shift started.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-slate-600">
          ShiftStarter connects pharmacists and pharmacy workers with pharmacies and employers —
          find shifts, fill shifts, and manage credentials in one place.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link to="/register?intent=worker">
            <Button className="w-full sm:w-auto">I&apos;m looking for shifts</Button>
          </Link>
          <Link to="/register?intent=pharmacy">
            <Button variant="secondary" className="w-full sm:w-auto">
              I run a pharmacy
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
}
