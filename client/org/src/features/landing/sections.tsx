import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Reveal } from "./Reveal";
import { ctaGold, ctaGhost, ctaPrimaryLg } from "./styles";

const WORKER_SIGNUP = "/register?intent=worker";
const PHARMACY_SIGNUP = "/register?intent=pharmacy";

interface SectionProps {
  dashboardPath: string | null;
}

/* ------------------------------------------------------------------ Audience data */

type Audience = "worker" | "owner" | "student";

const AUD: Record<
  Audience,
  {
    h: string;
    p: string;
    cta: string;
    steps: [string, string][];
  }
> = {
  worker: {
    h: "Work the shift. Earn $5 RxRewards extra.",
    p: "Every completed shift pays your full posted rate — exact pay date shown before you accept, about 3 business days standard, instant option available — plus $5 RxRewards into your Hub Wallet, every single time. Boosted shifts pay even more. Redeem from $50.",
    cta: "Claim my $5 RxRewards signup bonus",
    steps: [
      [
        "Build your profile in minutes",
        "Choose your skills, software and where you have worked. Licence verified against your college register.",
      ],
      [
        "Pick shifts that fit",
        "See the rate, the software, the team on site, the exact pay date — and the exact RxRewards — before you apply.",
      ],
      [
        "Get paid twice",
        "Full rate to your bank, $5 RxRewards to your Hub Wallet. Rate the pharmacy, build your ★, stack RxRewards shift after shift.",
      ],
    ],
  },
  owner: {
    h: "Fill the shift. Earn $10 RxRewards back.",
    p: "Post free. Pay only when filled — one hour at the shift rate, no subscription. Every completed shift earns your pharmacy $10 RxRewards in its Hub Wallet. Redeem from $100.",
    cta: "Post a shift free — earn $10 RxRewards",
    steps: [
      [
        "Post in minutes",
        "Date, rate, software, requirements. Boost hard-to-fill shifts with extra RxRewards.",
      ],
      [
        "Choose verified applicants",
        "Licence-checked professionals with ratings, skills and banner experience — you pick.",
      ],
      [
        "Pay only when filled",
        "One hour at the shift rate, charged after completion. Worker paid by the date shown upfront, $10 RxRewards land in your Hub Wallet.",
      ],
    ],
  },
  student: {
    h: "Start earning. Same $5 RxRewards bonus.",
    p: "Interns and pharmacy students join on the same offer: $5 RxRewards signup bonus once verified, $5 RxRewards per completed shift — all in your Hub Wallet, flu-season vaccine shifts included.",
    cta: "Claim my $5 RxRewards signup bonus",
    steps: [
      [
        "Join in minutes",
        "No licence number needed. Choose your school, skills and availability.",
      ],
      [
        "Pick student-friendly shifts",
        "Assistant and intern shifts near you, rate, pay date and RxRewards shown upfront.",
      ],
      [
        "Build your career early",
        "Get paid, earn RxRewards on every shift, collect ratings and banner experience before you graduate.",
      ],
    ],
  },
};

/* ------------------------------------------------------------------ Hero */

const FEED_ITEMS = [
  { icon: "🏁", title: "Shift completed — Mississauga", sub: "Shift Starter · paid by date shown upfront", amt: 5 },
  { icon: "⚡", title: "Boosted shift bonus", sub: "Shift Starter · added by the pharmacy", amt: 10 },
  { icon: "🎉", title: "Monthly promo — 10 shifts", sub: "Shift Starter · promo bonus", amt: 25 },
  { icon: "✅", title: "Verified signup bonus", sub: "Hub Wallet · welcome aboard", amt: 5 },
  { icon: "🏥", title: "Pharmacy filled a shift", sub: "Owner Hub Wallet · per completed booking", amt: 10 },
  { icon: "🏁", title: "Shift completed — Toronto", sub: "Shift Starter · full rate + rewards", amt: 5 },
];

function useCountdown(target: Date) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const diff = Math.max(0, Math.floor((target.getTime() - now) / 1000));
  return {
    days: Math.floor(diff / 86400),
    hours: Math.floor((diff % 86400) / 3600),
    mins: Math.floor((diff % 3600) / 60),
    secs: diff % 60,
  };
}

export function Hero({ dashboardPath }: SectionProps) {
  const [aud, setAud] = useState<Audience>("worker");
  const data = AUD[aud];
  const cd = useCountdown(new Date("2027-01-03T00:00:00-05:00"));

  const [feed, setFeed] = useState(FEED_ITEMS.slice(0, 3));
  const [bal, setBal] = useState(20);
  const feedIdx = useRef(3);
  const reduced = useRef(
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    if (reduced.current) return;
    const id = setInterval(() => {
      const item = FEED_ITEMS[feedIdx.current % FEED_ITEMS.length];
      feedIdx.current++;
      setBal((prev) => {
        const next = prev + item.amt;
        if (next > 85) {
          setFeed(FEED_ITEMS.slice(0, 3));
          return 20;
        }
        setFeed((f) => [item, ...f.slice(0, 2)]);
        return next;
      });
    }, 2600);
    return () => clearInterval(id);
  }, []);

  const pctToRedeem = Math.min(100, (bal / 50) * 100);

  return (
    <section id="top" className="relative overflow-hidden bg-gradient-to-b from-brand-navy via-brand-navy to-brand-navy-deep">
      {/* Floating coins */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute left-[10%] top-[20%] animate-float rounded-full bg-brand-gold px-3 py-1.5 font-archivo text-sm font-black text-brand-navy shadow-lg">
          +$5
        </div>
        <div className="absolute right-[15%] top-[35%] animate-float-slow rounded-full bg-brand-gold px-3 py-1.5 font-archivo text-sm font-black text-brand-navy shadow-lg">
          +$10
        </div>
        <div className="absolute left-[5%] top-[55%] hidden animate-float-fast rounded-full bg-brand-gold px-2.5 py-1 font-archivo text-xs font-black text-brand-navy shadow-lg sm:block">
          $
        </div>
      </div>

      <div className="relative mx-auto grid max-w-7xl items-start gap-10 px-4 pb-8 pt-10 lg:grid-cols-[1fr_420px] lg:gap-14 lg:pb-16 lg:pt-16">
        {/* Left column */}
        <div>
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-bold text-white backdrop-blur-sm">
            🏁 Ontario launch · <b className="text-brand-gold-light">Sunday, January 3, 2027</b>
          </span>

          <h1 className="mt-6 font-archivo text-4xl font-black italic tracking-tight text-white sm:text-5xl lg:text-6xl">
            Every shift
            <br />
            pays <span className="text-gradient-gold">twice.</span>
          </h1>

          <p className="mt-5 max-w-xl text-lg leading-relaxed text-blue-100">
            Canada's pharmacy-only relief marketplace — earn{" "}
            <span className="font-bold text-brand-gold">RxRewards</span> for every completed shift,
            stored in your <b className="text-white">Hub Wallet</b> — on top of your full posted rate.
            No subscription. No agency cut. Just the starting flag.
          </p>

          {/* Tiles */}
          <div className="mt-7 grid max-w-[600px] grid-cols-3 gap-3">
            {[
              { href: "#how", badge: "+$5 RxRewards", img: "/landing/calendar-icon.webp", title: "Shifts", sub: "Relief shifts near you" },
              { href: "#rxrewards", badge: "+$10 RxRewards", img: "/landing/wallet-icon.webp", title: "Hub Wallet", sub: "Your balance, in dollars" },
              { href: "#rewards", badge: "Promo", img: "/landing/coins-icon.webp", title: "RxRewards", sub: "Earn on every shift" },
            ].map((tile) => (
              <a
                key={tile.title}
                href={tile.href}
                className="group relative rounded-2xl border border-white/20 bg-white/[.08] p-4 text-center text-white transition hover:bg-white/[.15] hover:-translate-y-0.5"
              >
                <span className="absolute -top-2.5 right-2 rounded-md bg-red-600 px-2.5 py-0.5 font-archivo text-xs font-extrabold text-white shadow-md">
                  {tile.badge}
                </span>
                <img
                  src={tile.img}
                  alt=""
                  className="mx-auto mb-2 h-20 w-20 rounded-2xl border border-brand-gold-light/50 object-cover shadow-lg shadow-black/50 sm:h-28 sm:w-28"
                />
                <b className="font-archivo text-sm">{tile.title}</b>
                <span className="block text-xs text-blue-200">{tile.sub}</span>
              </a>
            ))}
          </div>

          {/* Audience toggle */}
          <div className="mt-7 inline-flex rounded-full border border-white/20 bg-white/5 p-1" role="group" aria-label="Choose your audience">
            {(["worker", "owner", "student"] as Audience[]).map((key) => {
              const labels: Record<Audience, string> = { worker: "Pharmacists & staff", owner: "Pharmacy owners", student: "Students" };
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={aud === key}
                  onClick={() => setAud(key)}
                  className={`rounded-full px-4 py-2 text-sm font-bold transition ${
                    aud === key
                      ? "bg-brand-blue text-white shadow"
                      : "text-blue-200 hover:text-white"
                  }`}
                >
                  {labels[key]}
                </button>
              );
            })}
          </div>

          <div className="mt-4" aria-live="polite">
            <h2 className="font-archivo text-xl font-black italic text-white sm:text-2xl">
              {data.h}
            </h2>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-blue-100">{data.p}</p>
          </div>

          {/* Request form */}
          <div className="mt-6 max-w-[600px] rounded-2xl border border-white/20 bg-white/[.07] p-5 backdrop-blur-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="font-archivo text-xl font-black italic text-white">Request a shift</h2>
              <p className="text-sm font-bold text-blue-100">
                📍 Ontario, CA &nbsp;
                <a href="#join" className="text-brand-gold-light underline underline-offset-2">
                  Change city
                </a>
              </p>
            </div>
            <div className="mt-4 space-y-2.5">
              <div className="relative rounded-xl bg-white">
                <div className="absolute left-5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-black" />
                <select className="w-full appearance-none bg-transparent py-4 pl-12 pr-4 font-public text-brand-navy">
                  <option>Pharmacist / technician / assistant</option>
                  <option>Pharmacy owner — I need staff</option>
                  <option>Intern / pharmacy student</option>
                </select>
              </div>
              <div className="relative rounded-xl bg-white">
                <div className="absolute left-5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-sm bg-black" />
                <input
                  type="text"
                  placeholder="Your city in Ontario"
                  className="w-full bg-transparent py-4 pl-12 pr-4 font-public text-brand-navy placeholder:text-slate-400"
                />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              {dashboardPath ? (
                <Link to={dashboardPath} className={`${ctaGold} flex-[1.5_1_300px]`}>
                  Go to dashboard
                </Link>
              ) : (
                <a href="#join" className={`${ctaGold} flex-[1.5_1_300px]`}>
                  {data.cta}
                </a>
              )}
              <a href="#rxrewards" className={`${ctaGhost} flex-[1_1_200px]`}>
                See how RxRewards grow
              </a>
            </div>
            <p className="mt-3 text-sm text-blue-100">
              Join free — <b className="text-brand-gold-light">+$5 RxRewards</b> on every completed shift for
              workers, <b className="text-brand-gold-light">+$10 RxRewards</b> for pharmacies. Redeem from{" "}
              <b className="text-white">$50</b>.
            </p>
          </div>

          {/* Stats */}
          <div className="mt-6 flex flex-wrap gap-6">
            {[
              { value: "$5 RxRewards", label: "per completed shift — worker" },
              { value: "$10 RxRewards", label: "per filled shift — pharmacy" },
              { value: "$50 to redeem", label: "workers & students · $100 pharmacies" },
            ].map((stat) => (
              <div key={stat.value} className="text-center">
                <b className="font-archivo text-lg text-brand-gold-light">{stat.value}</b>
                <span className="block text-xs text-blue-200">{stat.label}</span>
              </div>
            ))}
          </div>

          {/* Countdown */}
          <div className="mt-6" aria-label="Countdown to launch">
            <span className="text-xs font-bold uppercase tracking-widest text-blue-200">Green flag in</span>
            <div className="mt-2 flex gap-3">
              {[
                { val: cd.days, label: "days" },
                { val: cd.hours, label: "hours" },
                { val: cd.mins, label: "mins" },
                { val: cd.secs, label: "secs" },
              ].map((unit) => (
                <div key={unit.label} className="rounded-xl bg-white/10 px-4 py-2 text-center backdrop-blur-sm">
                  <b className="block font-archivo text-2xl font-black text-white">{unit.val}</b>
                  <span className="text-xs font-bold text-blue-200">{unit.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right column — Wallet panel */}
        <div className="sticky top-24 hidden space-y-3 lg:block">
          {/* Profile header card */}
          <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/[.08] p-3.5 backdrop-blur-sm">
            <img src="/landing/logo.jpg" alt="" className="h-10 w-10 rounded-full border bg-white object-contain border-white/20" />
            <div>
              <b className="text-sm text-white">Good morning, Priya</b>
              <span className="block text-xs text-blue-200">Pharmacist · Toronto, ON · ★ 4.9</span>
            </div>
          </div>

          {/* Hub Wallet card */}
          <div className="rounded-2xl border border-white/15 bg-white/[.08] p-5 backdrop-blur-sm">
            <div className="flex items-baseline justify-between text-xs font-bold text-blue-200">
              <span>Hub Wallet · RxRewards</span>
              <i className="not-italic text-brand-gold-light">In dollars</i>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-archivo text-4xl font-black text-white">${bal.toFixed(2)}</span>
              <span className="text-sm text-blue-200">in RxRewards</span>
            </div>
            <div className="mt-3 h-3 overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-gradient-to-r from-brand-blue to-brand-azure transition-all duration-500"
                style={{ width: `${pctToRedeem}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-blue-200">
              {bal >= 50
                ? `🎉 Redemption unlocked — $${bal.toFixed(2)} in RxRewards ready for gift cards!`
                : `$${(50 - bal).toFixed(2)} away from your $50 redemption — every completed shift gets you closer.`}
            </p>
          </div>

          {/* Reward line items */}
          <div className="space-y-1.5" aria-live="polite" aria-label="Recent RxRewards earnings">
            {feed.map((item, i) => (
              <div
                key={`${item.title}-${i}`}
                className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[.06] px-4 py-3 text-sm"
              >
                <span className="text-base">{item.icon}</span>
                <span className="flex-1">
                  <span className="block font-bold text-white">{item.title}</span>
                  <small className="text-xs text-blue-300">{item.sub}</small>
                </span>
                <b className="whitespace-nowrap font-archivo text-brand-gold-light">
                  +${item.amt.toFixed(2)}
                </b>
              </div>
            ))}
          </div>

          {/* Shift card */}
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[.06] px-4 py-3">
            <div className="flex-shrink-0 rounded-lg bg-brand-blue/30 px-3 py-2 text-center">
              <b className="block font-archivo text-sm text-white">Sat</b>
              <span className="text-xs text-blue-200">Jan 9</span>
            </div>
            <div className="flex-1">
              <h3 className="text-sm font-bold text-white">Relief Pharmacist</h3>
              <p className="text-xs text-blue-200">Mississauga · 9am–5pm · Kroll</p>
              <span className="text-xs font-bold text-brand-gold">⚡ Boosted +$10 RxRewards</span>
            </div>
            <div className="text-right">
              <b className="font-archivo text-sm text-white">$65/hr</b>
              <span className="block text-xs text-brand-gold-light">+$15 RxRewards</span>
            </div>
          </div>

          {/* Apply CTA */}
          <button
            type="button"
            onClick={() => document.getElementById("join")?.scrollIntoView({ behavior: "smooth" })}
            className="w-full rounded-full bg-brand-blue py-3.5 font-archivo text-sm font-extrabold text-white shadow-lg shadow-brand-blue/30 transition hover:bg-brand-blue/90"
          >
            Apply in one tap
          </button>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ Marquee */

const MARQUEE_WORDS = [
  "WORK",
  "EARN",
  "REDEEM",
  "REPEAT",
  "EVERY SHIFT PAYS TWICE",
  "$5 RxREWARDS PER SHIFT",
  "$10 RxREWARDS PER FILLED SHIFT",
  "$50 REDEMPTION MINIMUM",
  "ONE HUB WALLET",
];

export function MarqueeSection() {
  const items = useMemo(
    () =>
      [...MARQUEE_WORDS, ...MARQUEE_WORDS].map((w, i) => (
        <span key={i} className="flex items-center gap-6 px-6">
          <span className="font-archivo text-lg font-black uppercase tracking-wider text-brand-navy sm:text-xl">
            {w}
          </span>
          <img src="/landing/flag.webp" alt="" aria-hidden="true" className="h-8 w-14 object-contain sm:h-10 sm:w-20" />
        </span>
      )),
    [],
  );

  return (
    <div className="overflow-hidden border-y border-slate-200 bg-surface-ice py-4" aria-hidden="true">
      <div className="marquee-track animate-marquee">{items}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ How it works */

export function HowItWorksSection({ dashboardPath }: SectionProps) {
  const [aud, setAud] = useState<Audience>("worker");
  const steps = AUD[aud].steps;

  return (
    <section id="how" className="scroll-mt-20 bg-white py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-4">
        <Reveal className="mx-auto max-w-2xl text-center">
          <span className="text-sm font-bold uppercase tracking-widest text-brand-blue">How it works</span>
          <h2 className="mt-3 font-archivo text-3xl font-black italic tracking-tight text-brand-navy sm:text-4xl">
            Three taps to the starting line
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-slate-600">
            Verified Ontario pharmacy professionals, real relief shifts, and clear pay and rewards — for
            both sides of the counter.
          </p>
        </Reveal>

        <div className="mt-8 flex justify-center">
          <div className="inline-flex rounded-full bg-surface-muted p-1" role="group">
            {(["worker", "owner", "student"] as Audience[]).map((key) => {
              const labels: Record<Audience, string> = { worker: "Workers", owner: "Owners", student: "Students" };
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={aud === key}
                  onClick={() => setAud(key)}
                  className={`rounded-full px-5 py-2 text-sm font-bold transition ${
                    aud === key ? "bg-brand-blue text-white shadow" : "text-brand-navy hover:text-brand-blue"
                  }`}
                >
                  {labels[key]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-3">
          {steps.map((step, i) => (
            <Reveal key={step[0]} delay={i * 100}>
              <div className="h-full rounded-2xl border border-slate-200 bg-white p-6 transition hover:-translate-y-1 hover:shadow-lg">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-brand-blue to-brand-azure font-archivo text-xl font-black text-white">
                  0{i + 1}
                </span>
                <h3 className="mt-5 font-archivo text-lg font-bold text-brand-navy">{step[0]}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{step[1]}</p>
              </div>
            </Reveal>
          ))}
        </div>

        <Reveal className="mt-10 text-center">
          <Link
            to={dashboardPath ?? (aud === "owner" ? PHARMACY_SIGNUP : WORKER_SIGNUP)}
            className={ctaPrimaryLg}
          >
            {dashboardPath ? "Go to dashboard" : "Get started free"}
          </Link>
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ RxRewards ecosystem */

export function RxRewardsSection() {
  return (
    <section
      id="rxrewards"
      className="scroll-mt-20 bg-gradient-to-b from-brand-navy via-brand-navy-deep to-brand-navy py-20 text-white sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4">
        <Reveal className="mx-auto max-w-2xl text-center">
          <span className="text-sm font-bold uppercase tracking-widest text-brand-gold-light">
            RxRewards · Hub Wallet
          </span>
          <h2 className="mt-3 font-archivo text-3xl font-black italic tracking-tight sm:text-4xl">
            Work. Earn. Redeem. Repeat.
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-blue-100">
            Every completed shift pays twice — your full rate to your bank, and{" "}
            <b className="text-white">RxRewards into your Hub Wallet</b>. They accumulate without a cap, and{" "}
            <b className="text-white">shown in real dollars</b>, always. No points math, no games.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-6 lg:grid-cols-3">
          {/* Worker card */}
          <Reveal>
            <div className="h-full rounded-2xl border border-white/10 bg-white/5 p-6">
              <span className="inline-block rounded-full bg-brand-blue/30 px-3 py-1 text-xs font-bold text-brand-azure">
                For workers
              </span>
              <h3 className="mt-3 font-archivo text-xl font-bold">Earn on every shift</h3>
              <p className="mt-2 text-sm text-blue-100">
                Rewards land after the shift is completed and paid — never on a promise. Boosted shifts pay
                even more.
              </p>
              <div className="mt-4 space-y-2">
                {[
                  ["Per completed shift", "+$5 RxRewards"],
                  ["Verified signup bonus", "+$5 RxRewards"],
                  ["Boosted hard-to-fill shift", "+$ bonus"],
                  ["Redeem from", "$50 RxRewards"],
                ].map(([label, val]) => (
                  <div key={label} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2">
                    <span className="text-sm text-blue-200">{label}</span>
                    <b className="font-archivo text-sm text-brand-gold-light">{val}</b>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>

          {/* Pharmacy card */}
          <Reveal delay={100}>
            <div className="h-full rounded-2xl border border-brand-gold/30 bg-gradient-to-br from-brand-gold/10 to-brand-gold/5 p-6">
              <span className="inline-block rounded-full bg-brand-gold/20 px-3 py-1 text-xs font-bold text-brand-gold-light">
                For pharmacies
              </span>
              <h3 className="mt-3 font-archivo text-xl font-bold">Earn for filling shifts</h3>
              <p className="mt-2 text-sm text-blue-100">
                Post free, pay only when filled — and earn rewards back on every completed booking.
              </p>
              <div className="mt-4 space-y-2">
                {[
                  ["Per filled shift", "+$10 RxRewards"],
                  ["Posting a shift", "Free"],
                  ["Fee when filled", "1 hour at rate"],
                  ["Redeem from", "$100 RxRewards"],
                ].map(([label, val]) => (
                  <div key={label} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2">
                    <span className="text-sm text-blue-200">{label}</span>
                    <b className="font-archivo text-sm text-brand-gold-light">{val}</b>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>

          {/* Promo card */}
          <Reveal delay={200}>
            <div className="h-full rounded-2xl border border-white/10 bg-white/5 p-6">
              <span className="inline-block rounded-full bg-brand-green/20 px-3 py-1 text-xs font-bold text-green-300">
                Promos & boosts
              </span>
              <h3 className="mt-3 font-archivo text-xl font-bold">Stack even faster</h3>
              <p className="mt-2 text-sm text-blue-100">
                Monthly promos and boosted shifts stack on top of your standard rewards — shown upfront,
                before you apply.
              </p>
              <div className="mt-4 space-y-2">
                {[
                  ["10 shifts in a month (example)", "+$25 extra"],
                  ["Boosted shift bonus", "Added by the pharmacy"],
                ].map(([label, val]) => (
                  <div key={label} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2">
                    <span className="text-sm text-blue-200">{label}</span>
                    <b className="font-archivo text-sm text-brand-gold-light">{val}</b>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
        </div>

        {/* Hub Wallet banner */}
        <Reveal className="mt-12">
          <div className="relative flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            <div className="flex flex-1 items-center gap-5 rounded-2xl border border-white/10 bg-white/5 p-8">
              <div
                className="flex h-20 w-20 shrink-0 animate-float-slow items-center justify-center rounded-full bg-gradient-to-br from-brand-gold to-brand-gold-light font-archivo text-2xl font-black text-brand-navy shadow-lg"
                aria-hidden="true"
              >
                Rx
              </div>
              <div className="flex-1">
                <h3 className="font-archivo text-xl font-bold italic">Your Hub Wallet</h3>
                <p className="mt-1 max-w-2xl text-sm text-blue-100">
                  Your <b className="text-white">RxRewards</b> live in your Hub Wallet — one clear balance and
                  a simple history of every reward you earn. Redeem for gift cards from{" "}
                  <b className="text-white">$50 RxRewards</b> for individuals,{" "}
                  <b className="text-white">$100 RxRewards</b> for pharmacies.
                </p>
              </div>
            </div>
            <div className="shrink-0 rounded-2xl border border-brand-blue/40 bg-brand-navy-deep px-6 py-4 text-center shadow-lg sm:absolute sm:-right-2 sm:-top-2">
              <b className="block font-archivo text-lg text-brand-gold-light">$5 worker · $10 pharmacy</b>
              <span className="text-xs font-bold text-blue-200">every completed shift, in dollars</span>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ Calculator */

export function CalculatorSection() {
  const [shifts, setShifts] = useState(10);
  const [role, setRole] = useState<"worker" | "owner">("worker");

  const isOwner = role === "owner";
  const base = shifts * (isOwner ? 10 : 5);
  const promo = !isOwner && shifts >= 10 ? 25 : 0;
  const signup = isOwner ? 0 : 5;
  const yearTotal = (base + promo) * 12 + signup;
  const min = isOwner ? 100 : 50;
  const monthsToMin = Math.max(1, Math.ceil(min / (base + promo)));

  return (
    <section id="rewards" className="scroll-mt-20 bg-gradient-to-br from-brand-navy via-brand-navy-deep to-brand-navy py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-4">
        <div className="grid gap-9 overflow-hidden rounded-[30px] bg-gradient-to-br from-brand-navy-deep to-brand-navy p-6 shadow-2xl shadow-black/30 sm:p-10 lg:grid-cols-2">
          <div>
            <span className="text-sm font-bold uppercase tracking-widest text-brand-gold-light">
              RxRewards calculator
            </span>
            <h2 className="mt-3 font-archivo text-3xl font-black italic tracking-tight text-white sm:text-4xl">
              Do the double-pay math
            </h2>
            <p className="mt-3 text-sm text-blue-200">
              RxRewards land in your Hub Wallet after the shift is completed and paid. Slide to your pace —
              boosts and monthly promos stack on top.
            </p>

            <label className="mt-8 block font-bold text-white">
              Completed shifts per month:{" "}
              <span className="font-archivo text-xl text-brand-gold-light">{shifts}</span>
            </label>
            <input
              type="range"
              min={1}
              max={30}
              value={shifts}
              onChange={(e) => setShifts(+e.target.value)}
              className="mt-2 h-10 w-full accent-brand-gold"
            />

            <label className="mt-6 block font-bold text-white">I am a…</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as "worker" | "owner")}
              className="mt-2 w-full rounded-xl bg-white px-4 py-3 font-public text-brand-navy"
            >
              <option value="worker">Pharmacist / technician / assistant / student ($5 per shift)</option>
              <option value="owner">Pharmacy owner ($10 per filled shift)</option>
            </select>

            <p className="mt-4 text-sm text-blue-200">
              {isOwner
                ? "Owner rewards: $10 RxRewards per filled shift, redeemable from $100. Owner promotions to be announced at launch."
                : "Worker promo example: 10 completed shifts in a month earns an extra $25 RxRewards. Promotions may vary; final terms published at launch."}
            </p>
          </div>

          <div className="self-center rounded-2xl border border-white/20 bg-white/[.08] p-6" aria-live="polite">
            <div className="space-y-3">
              {[
                { label: "Base RxRewards / month", value: `$${base.toFixed(2)} RxRewards` },
                {
                  label: isOwner ? "Monthly promo bonus" : "Monthly promo bonus (example)",
                  value: isOwner ? "—" : promo ? "$25.00 RxRewards" : "$0.00 — reach 10 shifts",
                },
                {
                  label: "Signup bonus (verified registration)",
                  value: isOwner ? "—" : "$5.00 RxRewards",
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-4 border-b border-dashed border-white/20 py-3"
                >
                  <span className="text-sm text-blue-100">{row.label}</span>
                  <b className="whitespace-nowrap font-archivo text-sm text-white">{row.value}</b>
                </div>
              ))}
              <div className="flex items-center justify-between gap-4 pt-2">
                <span className="font-archivo text-lg font-black text-brand-gold-light">
                  RxRewards in year one
                </span>
                <span className="font-archivo text-xl font-black text-brand-gold-light">
                  ${yearTotal.toLocaleString("en-CA")}.00
                </span>
              </div>
            </div>
            <p className="mt-4 text-xs text-blue-200">
              That is ${yearTotal.toLocaleString("en-CA")}.00 in RxRewards in your Hub Wallet in year one.
              Redeem from ${min}. At this pace you clear the minimum in about {monthsToMin} month(s) — faster
              with boosted shifts and promos. RxRewards accumulate without a cap.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ Registration demo */

export function RegistrationDemoSection({ dashboardPath }: SectionProps) {
  const [tapped, setTapped] = useState<Set<string>>(new Set());
  const total = 18;
  const pct = Math.min(100, 20 + Math.round((tapped.size / total) * 80));

  const toggle = useCallback(
    (id: string) =>
      setTapped((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    [],
  );

  const Bubble = ({ id, label }: { id: string; label: string }) => (
    <button
      type="button"
      aria-pressed={tapped.has(id)}
      onClick={() => toggle(id)}
      className={`rounded-full border-2 px-4 py-2 text-sm font-bold transition ${
        tapped.has(id)
          ? "border-brand-blue bg-brand-blue text-white"
          : "border-slate-200 bg-white text-brand-navy hover:border-brand-blue"
      }`}
    >
      {label}
    </button>
  );

  return (
    <section className="bg-surface-paper py-20 sm:py-24">
      <div className="mx-auto grid max-w-6xl items-start gap-10 px-4 lg:grid-cols-2">
        <Reveal>
          <span className="text-sm font-bold uppercase tracking-widest text-brand-blue">Easy registration</span>
          <h2 className="mt-3 font-archivo text-3xl font-black italic tracking-tight text-brand-navy sm:text-4xl">
            Join in minutes.
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-slate-600">
            Name, phone and licence number are all you enter. Then simply choose your skills, the software
            you know, and where you've worked.
          </p>

          <div className="mt-8 space-y-4">
            {[
              {
                title: "✓ Verified before first shift",
                body: "Licences checked against your provincial college register. Students and assistants — no licence number needed to finish.",
              },
              {
                title: "✓ Paid by a date you see upfront",
                body: "Every shift shows its exact pay date before you accept — standard payout about 3 business days after completion, with an instant-payout option when you want it sooner. Your banking details stay private and secure — pharmacy owners never see them.",
              },
              {
                title: "✓ Owners pay only when filled",
                body: "A fee of one hour at the shift rate. No monthly subscription, ever — and $10 RxRewards back on every completed shift.",
              },
            ].map((feat) => (
              <div
                key={feat.title}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <b className="font-archivo text-brand-navy">{feat.title}</b>
                <p className="mt-1 text-sm text-slate-500">{feat.body}</p>
              </div>
            ))}
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="rounded-[26px] border border-slate-200 bg-white p-6 shadow-lg" aria-label="Build your profile">
            <div className="flex justify-between font-archivo font-extrabold text-brand-navy">
              <span>Your profile</span>
              <span>{pct}% complete</span>
            </div>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-surface-ice">
              <div
                className="h-full rounded-full bg-gradient-to-r from-brand-blue to-brand-azure transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>

            <h3 className="mt-5 font-archivo text-sm font-bold text-brand-navy">Your skills</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {["Injections", "Minor ailments", "Med reviews", "Compounding", "Blister packs", "Methadone"].map(
                (s) => (
                  <Bubble key={s} id={s} label={s} />
                ),
              )}
            </div>

            <h3 className="mt-5 font-archivo text-sm font-bold text-brand-navy">Software you know</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {["Kroll", "Fillware", "Healthwatch", "Nexxsys", "Propel Rx", "Other software"].map((s) => (
                <Bubble key={s} id={s} label={s} />
              ))}
            </div>

            <h3 className="mt-5 font-archivo text-sm font-bold text-brand-navy">Where have you worked?</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {["Independent", "Rexall", "Pharmasave", "Guardian", "Wholehealth", "IDA"].map((s) => (
                <Bubble key={s} id={s} label={s} />
              ))}
            </div>

            <p className="mt-4 text-xs text-slate-400">
              Banner names are shown as text; logos appear only with each chain's written authorization.
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ Compare */

const COMPARE_ROWS = [
  {
    feature: "Rewards for completed shifts",
    us: "✓ Both sides — $5 RxRewards worker, $10 RxRewards pharmacy, every completed shift, in your Hub Wallet",
    rg: "Not advertised",
    sp: "Not advertised",
    rb: "Not advertised",
    ss: "Not advertised",
  },
  {
    feature: "What owners pay",
    us: "Only when filled: 1 hour at the shift rate. No subscription",
    rg: "Flat monthly subscription per location",
    sp: "Booking & payment handled in app",
    rb: "12.5% pharmacy admin fee",
    ss: "Subscription packages to post",
  },
  {
    feature: "Processing fees",
    us: "Shown upfront on every booking — no surprises after the shift",
    rg: "Per its subscription terms",
    sp: "Card processing 2.9% + $0.30 charged separately",
    rb: "Included in admin fee",
    ss: "Pharmacy pays worker directly",
  },
  {
    feature: "Worker pay",
    us: "Full posted rate; exact pay date shown before you accept — about 3 business days standard, instant option available",
    rg: "Full posted rate; site says paid in 2–7 days, social posts advertise 48 hours",
    sp: "Full earnings; most paid within 48 hours",
    rb: "No platform fee for professionals; EFT paid Fridays",
    ss: "Paid directly by the pharmacy on invoice; platform doesn't handle payment",
  },
  {
    feature: "Focus",
    us: "Pharmacy only, Canada only — Ontario first",
    rg: "Pharmacy, several provinces",
    sp: "Pharmacy, 5 provinces + expanding into the US",
    rb: "Pharmacy and dental",
    ss: "Pharmacy, Ontario only",
  },
  {
    feature: "Boost a hard-to-fill shift",
    us: "✓ Extra RxRewards added by the pharmacy, on top of the standard $5",
    rg: "Rate negotiation",
    sp: "Rate negotiation",
    rb: "Rate negotiation",
    ss: "Set your rate",
  },
];

export function CompareSection() {
  return (
    <section
      id="compare"
      className="scroll-mt-20 border-y border-slate-200 bg-white py-20 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4">
        <Reveal className="mx-auto max-w-2xl text-center">
          <span className="text-sm font-bold uppercase tracking-widest text-brand-blue">
            The honest comparison
          </span>
          <h2 className="mt-3 font-archivo text-3xl font-black italic tracking-tight text-brand-navy sm:text-4xl">
            Good platforms exist.
            <br />
            None pays both sides.
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-slate-600">
            Relief Guru, ShiftPosts, Relief Buddy and STATshifts each do real things well. Here's where Shift
            Starter AI deliberately differs — based on each platform's own public positioning, December 2026.
          </p>
        </Reveal>

        {/* Desktop table */}
        <Reveal className="mt-12 hidden overflow-hidden rounded-2xl shadow-lg lg:block">
          <table className="w-full border-collapse bg-white">
            <thead>
              <tr>
                <th className="bg-brand-navy px-4 py-4 text-left font-archivo text-sm text-white">What matters</th>
                <th className="bg-gradient-to-br from-brand-blue to-blue-700 px-4 py-4 text-left font-archivo text-sm text-white">
                  Shift Starter AI
                </th>
                <th className="bg-brand-navy px-4 py-4 text-left font-archivo text-sm text-white">Relief Guru</th>
                <th className="bg-brand-navy px-4 py-4 text-left font-archivo text-sm text-white">ShiftPosts</th>
                <th className="bg-brand-navy px-4 py-4 text-left font-archivo text-sm text-white">Relief Buddy</th>
                <th className="bg-brand-navy px-4 py-4 text-left font-archivo text-sm text-white">STATshifts</th>
              </tr>
            </thead>
            <tbody>
              {COMPARE_ROWS.map((row) => (
                <tr key={row.feature} className="border-b border-slate-100">
                  <th className="px-4 py-4 text-left font-archivo text-sm font-bold text-brand-navy align-top">
                    {row.feature}
                  </th>
                  <td className="bg-surface-ice px-4 py-4 text-sm font-bold text-brand-navy align-top">
                    {row.us.startsWith("✓") ? (
                      <>
                        <span className="text-brand-green font-black">✓</span> {row.us.slice(2)}
                      </>
                    ) : (
                      row.us
                    )}
                  </td>
                  <td className="px-4 py-4 text-sm text-slate-600 align-top">{row.rg}</td>
                  <td className="px-4 py-4 text-sm text-slate-600 align-top">{row.sp}</td>
                  <td className="px-4 py-4 text-sm text-slate-600 align-top">{row.rb}</td>
                  <td className="px-4 py-4 text-sm text-slate-600 align-top">{row.ss}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Reveal>

        {/* Mobile cards */}
        <div className="mt-12 space-y-4 lg:hidden">
          {COMPARE_ROWS.map((row) => (
            <Reveal key={row.feature}>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="font-archivo text-sm font-bold text-brand-navy">{row.feature}</h3>
                <div className="mt-3 rounded-xl bg-surface-ice p-3">
                  <b className="text-xs text-brand-blue">Shift Starter AI</b>
                  <p className="mt-1 text-sm font-bold text-brand-navy">{row.us}</p>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-500">
                  <div><b>Relief Guru:</b> {row.rg}</div>
                  <div><b>ShiftPosts:</b> {row.sp}</div>
                  <div><b>Relief Buddy:</b> {row.rb}</div>
                  <div><b>STATshifts:</b> {row.ss}</div>
                </div>
              </div>
            </Reveal>
          ))}
        </div>

        <p className="mt-4 text-center text-xs text-slate-400">
          Sources (Dec 2026): reliefguru.com · shiftposts.com · reliefbuddy.com · statshifts.ca.
          Competitor features and pricing change — check their sites for current details.
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ Waitlist / Join */

export function WaitlistSection({ dashboardPath }: SectionProps) {
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = nameRef.current?.value.trim() ?? "";
    const email = emailRef.current?.value.trim() ?? "";
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setError("Add your name and a valid email so we can hold your spot.");
      setSubmitted(false);
      return;
    }
    setError("");
    setSubmitted(true);
  };

  return (
    <section id="join" className="scroll-mt-20 bg-surface-paper py-20 sm:py-24">
      <div className="mx-auto grid max-w-6xl items-start gap-10 px-4 lg:grid-cols-2">
        <Reveal>
          <span className="text-sm font-bold uppercase tracking-widest text-brand-blue">Join the grid</span>
          <h2 className="mt-3 font-archivo text-3xl font-black italic tracking-tight text-brand-navy sm:text-4xl">
            Be verified before
            <br />
            the green flag drops.
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-slate-600">
            Ontario launches Sunday, January 3, 2027, with first bookable shifts that day. Register early,
            get verified, and <b>$5 RxRewards</b> land in your Hub Wallet — students included, same offer.
            Then keep earning on every completed shift.
          </p>

          <div className="mt-8 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <b className="font-archivo text-brand-navy">
                Pharmacists · Technicians · Assistants · Interns & students
              </b>
              <p className="mt-1 text-sm text-slate-500">
                Four roles, one marketplace, one Hub Wallet. Canada only.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <b className="font-archivo text-brand-navy">Owners: post free, pay when filled</b>
              <p className="mt-1 text-sm text-slate-500">
                Your $10 RxRewards per shift start with your first completed booking.
              </p>
            </div>
          </div>
        </Reveal>

        <Reveal delay={100}>
          {dashboardPath ? (
            <div className="rounded-[26px] border border-slate-200 bg-white p-7 shadow-lg text-center">
              <h3 className="font-archivo text-xl font-bold text-brand-navy">You're already in!</h3>
              <p className="mt-2 text-slate-500">Head to your dashboard to manage your profile and shifts.</p>
              <Link to={dashboardPath} className={`${ctaPrimaryLg} mt-6`}>
                Go to dashboard
              </Link>
            </div>
          ) : (
            <form
              className="rounded-[26px] border border-slate-200 bg-white p-7 shadow-lg"
              noValidate
              onSubmit={handleSubmit}
            >
              <h3 className="font-archivo text-xl font-bold text-brand-navy">Join the waitlist</h3>
              <p className="mt-1 text-sm text-slate-500">
                Registration is opening soon in Ontario. Join the waitlist and we'll email you when it's your
                turn to get verified.
              </p>

              <label className="mt-5 block text-sm font-bold text-brand-navy">Full name</label>
              <input
                ref={nameRef}
                type="text"
                autoComplete="name"
                placeholder="Alex Nguyen"
                className="mt-1 w-full rounded-xl border-[1.5px] border-slate-200 bg-white px-4 py-3 text-brand-navy placeholder:text-slate-400"
              />

              <label className="mt-4 block text-sm font-bold text-brand-navy">Email</label>
              <input
                ref={emailRef}
                type="email"
                autoComplete="email"
                placeholder="alex@example.ca"
                className="mt-1 w-full rounded-xl border-[1.5px] border-slate-200 bg-white px-4 py-3 text-brand-navy placeholder:text-slate-400"
              />

              <label className="mt-4 block text-sm font-bold text-brand-navy">I am a…</label>
              <select className="mt-1 w-full rounded-xl border-[1.5px] border-slate-200 bg-white px-4 py-3 text-brand-navy">
                <option>Pharmacist</option>
                <option>Pharmacy technician</option>
                <option>Pharmacy assistant</option>
                <option>Intern / pharmacy student</option>
                <option>Pharmacy owner</option>
              </select>

              <label className="mt-4 block text-sm font-bold text-brand-navy">City (Ontario first)</label>
              <input
                type="text"
                placeholder="Toronto"
                className="mt-1 w-full rounded-xl border-[1.5px] border-slate-200 bg-white px-4 py-3 text-brand-navy placeholder:text-slate-400"
              />

              <div className="mt-5 flex gap-3 rounded-xl border border-slate-200 bg-surface-paper p-4">
                <input type="checkbox" id="casl-join" className="mt-0.5 h-6 w-6 shrink-0 accent-brand-blue" />
                <label htmlFor="casl-join" className="text-sm text-brand-ink">
                  Yes — email me about Shift Starter AI's launch, shifts and RxRewards. I can unsubscribe
                  anytime. (Optional; leave unchecked and we'll only use your details for your account.)
                </label>
              </div>

              <button type="submit" className={`${ctaGold} mt-5 w-full`}>
                Save my spot 🏁
              </button>

              {error && (
                <div className="mt-4 rounded-xl bg-red-50 p-4 text-sm font-bold text-red-700" role="status">
                  {error}
                </div>
              )}
              {submitted && (
                <div className="mt-4 rounded-xl bg-green-50 p-4 text-sm font-bold text-green-700" role="status">
                  🏁 You're on the grid! We'll email you when registration opens so you can get verified and
                  claim your $5 RxRewards Hub Wallet bonus.
                </div>
              )}
            </form>
          )}
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ FAQ */

const FAQS = [
  {
    q: "What are RxRewards and the Hub Wallet?",
    a: "RxRewards are what you earn on Shift Starter — shown in real dollars — a $5 reward reads as $5. The Hub Wallet is where they live: one clear balance and a simple history of every reward you earn. Redeem for gift cards from $50 RxRewards (individuals) or $100 (pharmacies).",
  },
  {
    q: "How do shift rewards actually work?",
    a: "Complete a shift and get paid, and $5 RxRewards land in the worker's Hub Wallet and $10 RxRewards in the pharmacy's. Rewards accumulate without a cap. A reward only accrues once the shift is completed and payment is received.",
  },
  {
    q: "What does it cost a pharmacy?",
    a: "Posting is free. When a shift is filled, the fee is one hour at the shift's hourly rate. No monthly subscription, no charge for unfilled shifts — and you earn $10 RxRewards back on every completed shift.",
  },
  {
    q: "When do workers get paid?",
    a: "Every shift shows its exact pay date before you accept it. Standard payout is about 3 business days after the completed shift, at the full posted rate, with an instant-payout option when you want it sooner. Your banking details stay private and secure — pharmacy owners never see them.",
  },
  {
    q: "I'm a student. Can I join?",
    a: "Yes — interns and pharmacy students are one of our four roles, with the same $5 RxRewards verified-signup bonus. No licence number is needed to complete your profile.",
  },
  {
    q: "What is a boosted shift?",
    a: "For hard-to-fill shifts, a pharmacy can add extra RxRewards on top of the standard $5, shown right on the listing, so workers see the full reward before applying.",
  },
  {
    q: "Where and when does it launch?",
    a: "Ontario first, Sunday, January 3, 2027. Canada only, pharmacy only — then province by province.",
  },
];

export function FaqSection() {
  return (
    <section id="faq" className="scroll-mt-20 bg-white py-20 sm:py-24">
      <div className="mx-auto max-w-[820px] px-4">
        <Reveal className="text-center">
          <span className="text-sm font-bold uppercase tracking-widest text-brand-blue">Questions</span>
          <h2 className="mt-3 font-archivo text-3xl font-black italic tracking-tight text-brand-navy sm:text-4xl">
            Before you ask
          </h2>
        </Reveal>

        <Reveal className="mt-10 space-y-3">
          {FAQS.map((faq) => (
            <details
              key={faq.q}
              className="group rounded-2xl border border-slate-200 bg-white open:shadow-md"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-6 py-5 font-archivo font-extrabold text-brand-navy [&::-webkit-details-marker]:hidden">
                {faq.q}
                <span className="shrink-0 text-brand-blue transition-transform group-open:rotate-180">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </span>
              </summary>
              <p className="px-6 pb-6 leading-relaxed text-slate-600">{faq.a}</p>
            </details>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ Footer */

export function LandingFooter({ dashboardPath }: SectionProps) {
  return (
    <footer className="bg-brand-navy text-blue-100">
      <div className="mx-auto max-w-6xl px-4 py-11">
        <div className="flex flex-wrap items-start justify-between gap-8">
          <div>
            <a href="#top" className="inline-block rounded-xl bg-white p-1">
              <img src="/landing/logo.jpg" alt="Shift Starter Rx" className="h-16 rounded-lg" />
            </a>
            <p className="mt-4 max-w-sm text-sm leading-relaxed">
              Every shift pays twice. Work. Earn. Redeem. Repeat.
              <br />
              Ontario launch — Sunday, January 3, 2027.
            </p>
          </div>
          <div>
            <p>
              <b className="text-white">Launching in Ontario</b>
              <br />
              Sunday, January 3, 2027.
              <br />
              Canada only, pharmacy only.
            </p>
          </div>
        </div>
      </div>
      <div className="border-t border-white/15">
        <div className="mx-auto max-w-6xl px-4 py-5 text-xs text-blue-300/70">
          RxRewards program terms apply. Rewards accrue only after a shift is completed and payment is
          received. Redemption minimums: $50 RxRewards for individuals, $100 RxRewards for pharmacies.
          Promotional offers shown are examples and may change; final terms published at launch. Payout timing
          shown is the standard estimate — your exact pay date is displayed on each shift before you accept it.
        </div>
      </div>
      <div className="checker-bar" aria-hidden="true" />
    </footer>
  );
}
