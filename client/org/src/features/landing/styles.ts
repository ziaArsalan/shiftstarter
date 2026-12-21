/** Shared class strings for landing-page calls to action (links styled as pill buttons). */
const ctaBase =
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-azure focus-visible:ring-offset-2";

export const ctaPrimary = `${ctaBase} bg-brand-blue px-5 py-2.5 text-sm text-white shadow-sm hover:bg-brand-navy`;

export const ctaPrimaryLg = `${ctaBase} bg-brand-blue px-7 py-3.5 text-base text-white shadow-lg shadow-brand-blue/25 hover:bg-brand-navy`;

export const ctaSecondaryLg = `${ctaBase} border border-brand-navy/15 bg-white px-7 py-3.5 text-base text-brand-navy hover:border-brand-blue hover:text-brand-blue`;

/** For use on navy / blue backgrounds. */
export const ctaOnDarkLg = `${ctaBase} bg-white px-7 py-3.5 text-base text-brand-navy shadow-lg hover:bg-surface-muted focus-visible:ring-offset-brand-navy`;

export const ctaOutlineOnDarkLg = `${ctaBase} border border-white/40 px-7 py-3.5 text-base text-white hover:bg-white/10 focus-visible:ring-offset-brand-navy`;

export const eyebrow = "text-sm font-bold uppercase tracking-widest text-brand-blue";

export const sectionTitle = "mt-3 text-3xl font-bold tracking-tight text-brand-navy sm:text-4xl";

export const sectionLead = "mt-4 text-lg leading-relaxed text-slate-600";
