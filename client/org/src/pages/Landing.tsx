import { useAuth } from "@shared/features/auth/AuthContext";
import { dashboardPathFor } from "@shared/features/auth/guards";
import { LandingHeader } from "../features/landing/LandingHeader";
import {
  BrowseSection,
  FaqSection,
  Hero,
  HowItWorksSection,
  LandingFooter,
  PharmacySection,
  SignUpBand,
  WhySection,
  WorkerSection,
} from "../features/landing/sections";

export function Landing() {
  const { session, me } = useAuth();
  // Signed-in visitors get one "Go to dashboard" action in place of the sign-up calls to action.
  const dashboardPath = session ? dashboardPathFor(me?.capabilities) : null;

  return (
    <div className="min-h-screen bg-surface text-brand-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-brand-navy focus:shadow-lg"
      >
        Skip to content
      </a>
      <LandingHeader dashboardPath={dashboardPath} />
      <main id="main">
        <Hero dashboardPath={dashboardPath} />
        <WorkerSection dashboardPath={dashboardPath} />
        <BrowseSection />
        <PharmacySection dashboardPath={dashboardPath} />
        <WhySection />
        <HowItWorksSection dashboardPath={dashboardPath} />
        <FaqSection />
        <SignUpBand dashboardPath={dashboardPath} />
      </main>
      <LandingFooter dashboardPath={dashboardPath} />
    </div>
  );
}
