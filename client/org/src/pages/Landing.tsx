import { useAuth } from "@shared/features/auth/AuthContext";
import { dashboardPathFor } from "@shared/features/auth/guards";
import { LandingHeader } from "../features/landing/LandingHeader";
import {
  CalculatorSection,
  CompareSection,
  FaqSection,
  Hero,
  HowItWorksSection,
  LandingFooter,
  MarqueeSection,
  RegistrationDemoSection,
  RxRewardsSection,
  WaitlistSection,
} from "../features/landing/sections";

export function Landing() {
  const { session, me } = useAuth();
  const dashboardPath = session ? dashboardPathFor(me?.capabilities) : null;

  return (
    <div className="min-h-screen font-public">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-brand-navy focus:shadow-lg"
      >
        Skip to content
      </a>
      <div className="checker-bar" aria-hidden="true" />
      <LandingHeader dashboardPath={dashboardPath} />
      <main id="main">
        <Hero dashboardPath={dashboardPath} />
        <MarqueeSection />
        <HowItWorksSection dashboardPath={dashboardPath} />
        <RxRewardsSection />
        <CalculatorSection />
        <RegistrationDemoSection dashboardPath={dashboardPath} />
        <CompareSection />
        <WaitlistSection dashboardPath={dashboardPath} />
        <FaqSection />
      </main>
      <LandingFooter dashboardPath={dashboardPath} />
    </div>
  );
}
