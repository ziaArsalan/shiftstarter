import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "./Icon";
import { ProductPreview } from "./ProductPreview";
import { Reveal } from "./Reveal";
import {
  ctaOnDarkLg,
  ctaOutlineOnDarkLg,
  ctaPrimaryLg,
  ctaSecondaryLg,
  eyebrow,
  sectionLead,
  sectionTitle,
} from "./styles";

const WORKER_SIGNUP = "/register?intent=worker";
const PHARMACY_SIGNUP = "/register?intent=pharmacy";

interface SectionProps {
  /** Set when the visitor is signed in; calls to action then lead to their dashboard. */
  dashboardPath: string | null;
}

/* ------------------------------------------------------------------ Hero */

const HERO_POINTS = ["Verified credentials", "Rates you can negotiate", "Rewards on completed shifts"];

export function Hero({ dashboardPath }: SectionProps) {
  return (
    <section id="top" className="relative overflow-hidden bg-gradient-to-b from-surface-muted to-white">
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pb-20 pt-12 sm:pt-16 lg:grid-cols-2 lg:gap-10 lg:pb-28 lg:pt-20">
        <div className="text-center lg:text-left">
          <span className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-brand-blue shadow-sm ring-1 ring-slate-200">
            <Icon name="bolt" className="h-4 w-4" />
            Pharmacy staffing, started fast
          </span>
          <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-brand-navy sm:text-5xl lg:text-6xl">
            Pharmacy relief shifts,{" "}
            <span className="bg-gradient-to-r from-brand-blue to-brand-azure bg-clip-text text-transparent">
              found and filled fast.
            </span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-slate-600 lg:mx-0">
            ShiftStarter connects pharmacists, technicians and assistants with the pharmacies that
            need them. Find a shift or fill one, agree the terms, and get your shift started.
          </p>

          <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center lg:justify-start">
            {dashboardPath ? (
              <Link to={dashboardPath} className={ctaPrimaryLg}>
                Go to dashboard <Icon name="arrowRight" />
              </Link>
            ) : (
              <>
                <Link to={WORKER_SIGNUP} className={ctaPrimaryLg}>
                  I&apos;m looking for shifts
                </Link>
                <Link to={PHARMACY_SIGNUP} className={ctaSecondaryLg}>
                  I run a pharmacy
                </Link>
              </>
            )}
          </div>

          <ul className="mt-8 flex flex-col items-center gap-x-6 gap-y-2 text-sm font-medium text-brand-ink sm:flex-row sm:flex-wrap sm:justify-center lg:justify-start">
            {HERO_POINTS.map((point) => (
              <li key={point} className="flex items-center gap-2">
                <span className="text-brand-blue">
                  <Icon name="check" className="h-4 w-4" />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>

        <ProductPreview />
      </div>
    </section>
  );
}

/* ------------------------------------------- Workers: pick up your next shift */

const WORKER_CHOICES: Array<{ icon: IconName; lead: string; title: string; body: string }> = [
  {
    icon: "mapPin",
    lead: "Where you want",
    title: "Shifts near you",
    body: "Search open shifts by location and see how far each pharmacy is before you apply.",
  },
  {
    icon: "calendar",
    lead: "When you want",
    title: "On your calendar",
    body: "Set your availability and filter by date, so you only see shifts you can actually take.",
  },
  {
    icon: "clock",
    lead: "For as long as you want",
    title: "One shift or many",
    body: "Pick up a single relief day or build a regular week. There is no minimum commitment.",
  },
  {
    icon: "dollar",
    lead: "At the rate you want",
    title: "Your rate, on the table",
    body: "Every shift shows its hourly rate up front, and you can request a different one.",
  },
];

export function WorkerSection({ dashboardPath }: SectionProps) {
  return (
    <section id="workers" className="scroll-mt-20 bg-white py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-4">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className={eyebrow}>For pharmacy workers</p>
          <h2 className={sectionTitle}>Pick up your next shift</h2>
          <p className={sectionLead}>
            Relief work should fit around your life, not the other way round. ShiftStarter puts the
            four things that matter in your hands.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {WORKER_CHOICES.map((choice, index) => (
            <Reveal key={choice.lead} delay={index * 80}>
              <div className="h-full rounded-2xl border border-slate-200 bg-white p-6 transition hover:-translate-y-1 hover:border-brand-azure hover:shadow-lg">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-surface-muted text-brand-blue">
                  <Icon name={choice.icon} className="h-6 w-6" />
                </span>
                <p className="mt-5 text-sm font-bold uppercase tracking-wide text-brand-blue">
                  {choice.lead}
                </p>
                <h3 className="mt-1 text-lg font-bold text-brand-navy">{choice.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{choice.body}</p>
              </div>
            </Reveal>
          ))}
        </div>

        <Reveal className="mt-10 text-center">
          <Link to={dashboardPath ?? WORKER_SIGNUP} className={ctaPrimaryLg}>
            {dashboardPath ? "Go to dashboard" : "Create your worker profile"}
            <Icon name="arrowRight" />
          </Link>
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------------------------------ Browse shifts by role */

const ROLES = [
  {
    title: "Pharmacists",
    body: "Relief and part-time dispensary shifts, with script volume and on-site support listed.",
  },
  {
    title: "Pharmacy technicians",
    body: "Technician shifts posted by pharmacies that need an extra pair of trained hands.",
  },
  {
    title: "Pharmacy assistants",
    body: "Assistant shifts to keep the counter and the workflow moving on busy days.",
  },
];

const FILTERS = ["Role", "Date", "Distance", "Hourly rate"];

export function BrowseSection() {
  return (
    <section className="bg-surface-muted py-20 sm:py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 lg:grid-cols-5">
        <Reveal className="lg:col-span-2">
          <p className={eyebrow}>Browse shifts for</p>
          <h2 className={sectionTitle}>Every role behind the counter</h2>
          <p className={sectionLead}>
            New shifts appear as pharmacies post them. Narrow the list down to the ones that suit
            you with a few filters.
          </p>
          <ul className="mt-6 flex flex-wrap gap-2" aria-label="Shift filters">
            {FILTERS.map((filter) => (
              <li
                key={filter}
                className="rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-brand-navy ring-1 ring-slate-200"
              >
                {filter}
              </li>
            ))}
          </ul>
        </Reveal>

        <div className="grid gap-4 lg:col-span-3">
          {ROLES.map((role, index) => (
            <Reveal key={role.title} delay={index * 80}>
              <div className="flex items-start gap-4 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-blue to-brand-azure text-white">
                  <Icon name="users" />
                </span>
                <div>
                  <h3 className="text-lg font-bold text-brand-navy">{role.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">{role.body}</p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------- Pharmacies: the old way vs ours */

const OLD_WAY = [
  "Phone calls and group chats to find anyone who is free",
  "No way to check credentials before the shift starts",
  "Rate and hours settled in scattered messages",
  "The same shift details typed out again every time",
];

const NEW_WAY = [
  "Post a shift once and let qualified workers apply",
  "See verified credentials before you choose",
  "Accept, counter or decline changes in one place",
  "Every step recorded on the shift's history timeline",
];

export function PharmacySection({ dashboardPath }: SectionProps) {
  return (
    <section id="pharmacies" className="scroll-mt-20 bg-white pt-20 sm:pt-24">
      <div className="mx-auto max-w-6xl px-4">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className={eyebrow}>For pharmacies and employers</p>
          <h2 className={sectionTitle}>Fill your shifts faster</h2>
          <p className={sectionLead}>
            Covering a shift used to mean working through a contact list and hoping someone picked
            up. ShiftStarter replaces the scramble with one clear workflow.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          <Reveal>
            <div className="h-full rounded-2xl border border-slate-200 bg-surface-muted p-8">
              <h3 className="text-xl font-bold text-slate-700">The old way</h3>
              <ul className="mt-6 space-y-4">
                {OLD_WAY.map((item) => (
                  <li key={item} className="flex items-start gap-3 text-slate-600">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-500">
                      <Icon name="close" className="h-3.5 w-3.5" />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
          <Reveal delay={100}>
            <div className="h-full rounded-2xl bg-gradient-to-br from-brand-navy to-brand-blue p-8 text-white shadow-xl shadow-brand-navy/20">
              <h3 className="text-xl font-bold">With ShiftStarter</h3>
              <ul className="mt-6 space-y-4">
                {NEW_WAY.map((item) => (
                  <li key={item} className="flex items-start gap-3 text-blue-50">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-brand-blue">
                      <Icon name="check" className="h-3.5 w-3.5" />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        </div>

        <Reveal className="mt-10 text-center">
          <Link to={dashboardPath ?? PHARMACY_SIGNUP} className={ctaPrimaryLg}>
            {dashboardPath ? "Go to dashboard" : "Post your first shift"}
            <Icon name="arrowRight" />
          </Link>
        </Reveal>
      </div>

      {/* Wave divider into the navy "why" band */}
      <svg
        viewBox="0 0 1440 120"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="mt-16 block h-16 w-full text-brand-navy sm:h-24"
      >
        <path
          fill="currentColor"
          d="M0 64c180 48 360 56 540 32s360-80 540-72 270 40 360 56v40H0z"
        />
      </svg>
    </section>
  );
}

/* ------------------------------------------------------ Why choose ShiftStarter */

const REASONS: Array<{ icon: IconName; title: string; body: string }> = [
  { icon: "bolt", title: "Fast", body: "Post a shift or apply to one in minutes, not an afternoon of calls." },
  { icon: "sliders", title: "Simple", body: "Applications, bookings and changes all live in one place." },
  { icon: "shieldCheck", title: "Qualified", body: "Workers upload their credentials for review before they are verified." },
  { icon: "eye", title: "Transparent", body: "Rate, hours, location and on-site support are shown before anyone commits." },
  { icon: "dollar", title: "Negotiable", body: "Either side can propose changes, then accept, counter or decline." },
  { icon: "gift", title: "Rewarding", body: "Completed shifts earn rewards you can track in your account." },
  { icon: "building", title: "Built for teams", body: "Run several locations and invite managers to help with staffing." },
  { icon: "bell", title: "Always in the loop", body: "Notifications tell you the moment something needs your attention." },
];

export function WhySection() {
  return (
    <section id="why" className="scroll-mt-20 bg-brand-navy pb-20 pt-10 text-white sm:pb-24">
      <div className="mx-auto max-w-6xl px-4">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-bold uppercase tracking-widest text-brand-azure">
            Why choose ShiftStarter
          </p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
            Everything a shift needs, start to finish
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-blue-100">
            One platform for both sides of the counter, designed to take the friction out of relief
            staffing.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {REASONS.map((reason, index) => (
            <Reveal key={reason.title} delay={(index % 4) * 80}>
              <div className="h-full rounded-2xl border border-white/10 bg-white/5 p-6 transition hover:bg-white/10">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-blue to-brand-azure text-white">
                  <Icon name={reason.icon} />
                </span>
                <h3 className="mt-4 text-lg font-bold">{reason.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-blue-100">{reason.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- How it works */

type Audience = "worker" | "pharmacy";

const STEPS: Record<Audience, Array<{ title: string; body: string }>> = {
  worker: [
    { title: "Create your profile", body: "Sign up, choose your role and tell pharmacies about your experience." },
    { title: "Add your credentials", body: "Upload your licence and documents so they can be reviewed and verified." },
    { title: "Find and apply", body: "Search open shifts, then apply as posted or request changes to the terms." },
    { title: "Work and earn", body: "Get booked, work the shift and collect your reward when it is completed." },
  ],
  pharmacy: [
    { title: "Set up your pharmacy", body: "Register your organization, add your locations and invite your managers." },
    { title: "Post a shift", body: "Set the role, date, hours, rate and the details a relief worker needs to know." },
    { title: "Review applicants", body: "Compare applicants, then assign one or respond to a requested change." },
    { title: "Shift booked", body: "The agreed terms are locked in on the booking and everyone is notified." },
  ],
};

const AUDIENCE_TABS: Array<{ value: Audience; label: string }> = [
  { value: "worker", label: "I'm looking for shifts" },
  { value: "pharmacy", label: "I run a pharmacy" },
];

export function HowItWorksSection({ dashboardPath }: SectionProps) {
  const [audience, setAudience] = useState<Audience>("worker");
  const baseId = useId();
  const panelId = `${baseId}-panel`;

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next: Audience = audience === "worker" ? "pharmacy" : "worker";
    setAudience(next);
    document.getElementById(`${baseId}-tab-${next}`)?.focus();
  };

  return (
    <section id="how-it-works" className="scroll-mt-20 bg-white py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-4">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className={eyebrow}>How it works</p>
          <h2 className={sectionTitle}>Four steps to a booked shift</h2>
          <p className={sectionLead}>Choose your side to see how ShiftStarter works for you.</p>
        </Reveal>

        <div className="mt-8 flex justify-center">
          <div
            role="tablist"
            aria-label="Choose your side"
            onKeyDown={onKeyDown}
            className="inline-flex w-full max-w-md rounded-full bg-surface-muted p-1 sm:w-auto"
          >
            {AUDIENCE_TABS.map((tab) => {
              const selected = audience === tab.value;
              return (
                <button
                  key={tab.value}
                  id={`${baseId}-tab-${tab.value}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={panelId}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setAudience(tab.value)}
                  className={`flex-1 rounded-full px-4 py-2.5 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-azure sm:px-6 ${
                    selected ? "bg-brand-blue text-white shadow" : "text-brand-navy hover:text-brand-blue"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div id={panelId} role="tabpanel" aria-labelledby={`${baseId}-tab-${audience}`} className="mt-12">
          <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS[audience].map((step, index) => (
              <li key={step.title} className="relative rounded-2xl border border-slate-200 bg-white p-6">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-brand-blue to-brand-azure text-lg font-bold text-white">
                  {index + 1}
                </span>
                <h3 className="mt-4 text-lg font-bold text-brand-navy">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.body}</p>
              </li>
            ))}
          </ol>

          <div className="mt-10 text-center">
            <Link
              to={dashboardPath ?? (audience === "worker" ? WORKER_SIGNUP : PHARMACY_SIGNUP)}
              className={ctaPrimaryLg}
            >
              {dashboardPath
                ? "Go to dashboard"
                : audience === "worker"
                  ? "Sign up as a worker"
                  : "Sign up as a pharmacy"}
              <Icon name="arrowRight" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------------- FAQ */

const FAQS = [
  {
    question: "Who can use ShiftStarter?",
    answer:
      "Pharmacists, pharmacy technicians and pharmacy assistants looking for shifts, and the pharmacies and employers who need to fill them.",
  },
  {
    question: "How are workers verified?",
    answer:
      "Workers upload their licence and supporting documents to their profile. Each credential is reviewed, and its status is shown as pending, approved or rejected.",
  },
  {
    question: "Can the rate or hours be negotiated?",
    answer:
      "Yes. A worker can apply to a shift as posted or request changes to the hourly rate, the start and end time, on-site support or reimbursements. The pharmacy can accept, make a counter offer or decline.",
  },
  {
    question: "How do rewards work?",
    answer:
      "Completed shifts earn rewards. You can see your balance and the full history on the Rewards page of your account.",
  },
  {
    question: "Can I manage more than one pharmacy location?",
    answer:
      "Yes. An organization can add several locations and invite managers, so the right people can post shifts and review applicants.",
  },
  {
    question: "Do I need to install anything?",
    answer:
      "No. ShiftStarter runs in your browser and is designed to work on a phone, a tablet or a computer.",
  },
];

export function FaqSection() {
  return (
    <section id="faq" className="scroll-mt-20 bg-surface-muted py-20 sm:py-24">
      <div className="mx-auto max-w-3xl px-4">
        <Reveal className="text-center">
          <p className={eyebrow}>Questions</p>
          <h2 className={sectionTitle}>Frequently asked questions</h2>
        </Reveal>

        <Reveal className="mt-10 space-y-3">
          {FAQS.map((faq) => (
            <details key={faq.question} className="group rounded-2xl bg-white ring-1 ring-slate-200 open:shadow-md">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-6 py-5 text-left text-base font-semibold text-brand-navy focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-azure [&::-webkit-details-marker]:hidden">
                {faq.question}
                <span className="shrink-0 text-brand-blue transition-transform group-open:rotate-180">
                  <Icon name="chevronDown" />
                </span>
              </summary>
              <p className="px-6 pb-6 leading-relaxed text-slate-600">{faq.answer}</p>
            </details>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------------- CTA band */

export function SignUpBand({ dashboardPath }: SectionProps) {
  return (
    <section className="bg-white px-4 py-20 sm:py-24">
      <Reveal className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-gradient-to-r from-brand-blue to-brand-azure px-6 py-14 text-center text-white shadow-2xl shadow-brand-blue/30 sm:px-12 sm:py-16">
        <div aria-hidden="true" className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10" />
        <div aria-hidden="true" className="absolute -bottom-20 -left-10 h-64 w-64 rounded-full bg-white/10" />
        <div className="relative">
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Get your shift started.</h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-blue-50">
            Sign up today, whether you are looking for your next shift or need to fill one.
          </p>
          <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            {dashboardPath ? (
              <Link to={dashboardPath} className={ctaOnDarkLg}>
                Go to dashboard <Icon name="arrowRight" />
              </Link>
            ) : (
              <>
                <Link to={WORKER_SIGNUP} className={ctaOnDarkLg}>
                  Find shifts
                </Link>
                <Link to={PHARMACY_SIGNUP} className={ctaOutlineOnDarkLg}>
                  Fill shifts
                </Link>
              </>
            )}
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/* ------------------------------------------------------------------- Footer */

const FOOTER_EXPLORE = [
  { href: "#workers", label: "For workers" },
  { href: "#pharmacies", label: "For pharmacies" },
  { href: "#why", label: "Why ShiftStarter" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#faq", label: "FAQ" },
];

const footerLink = "text-sm text-blue-100 transition hover:text-white";

export function LandingFooter({ dashboardPath }: SectionProps) {
  const account = dashboardPath
    ? [{ to: dashboardPath, label: "Go to dashboard" }]
    : [
        { to: WORKER_SIGNUP, label: "Sign up as a worker" },
        { to: PHARMACY_SIGNUP, label: "Sign up as a pharmacy" },
        { to: "/login", label: "Log in" },
        { to: "/forgot-password", label: "Reset your password" },
      ];

  return (
    <footer className="bg-brand-navy-deep text-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2">
          <a href="#top" className="inline-block rounded-xl bg-white p-3">
            <img src="/shiftstarter-logo.png" alt="ShiftStarter" className="h-10 w-auto" />
          </a>
          <p className="mt-5 max-w-sm text-sm leading-relaxed text-blue-100">
            The staffing platform that connects pharmacists and pharmacy workers with pharmacies
            and employers. Find shifts, fill shifts and manage credentials in one place.
          </p>
        </div>

        <nav aria-label="Explore">
          <h2 className="text-sm font-bold uppercase tracking-widest text-brand-azure">Explore</h2>
          <ul className="mt-4 space-y-3">
            {FOOTER_EXPLORE.map((link) => (
              <li key={link.href}>
                <a href={link.href} className={footerLink}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Account">
          <h2 className="text-sm font-bold uppercase tracking-widest text-brand-azure">Account</h2>
          <ul className="mt-4 space-y-3">
            {account.map((link) => (
              <li key={link.to}>
                <Link to={link.to} className={footerLink}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-6 text-sm text-blue-200 sm:flex-row">
          <p>© {new Date().getFullYear()} ShiftStarter. All rights reserved.</p>
          <a href="https://shiftstarter.ca" className="hover:text-white">
            shiftstarter.ca
          </a>
        </div>
      </div>
    </footer>
  );
}
