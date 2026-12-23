import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ctaPrimary } from "./styles";

const NAV_LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#rxrewards", label: "RxRewards" },
  { href: "#rewards", label: "Calculator" },
  { href: "#compare", label: "Compare" },
  { href: "#faq", label: "FAQ" },
];

export function LandingHeader({ dashboardPath }: { dashboardPath: string | null }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const desktop = window.matchMedia("(min-width: 1024px)");
    const onResize = () => {
      if (desktop.matches) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    desktop.addEventListener("change", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      desktop.removeEventListener("change", onResize);
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <header
      className={`sticky top-0 z-40 backdrop-blur-md transition-shadow ${
        scrolled || open
          ? "border-b border-white/10 bg-brand-navy/95 shadow-lg shadow-black/20"
          : "bg-brand-navy/80"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:h-20">
        <a href="#top" className="shrink-0 rounded" onClick={close}>
          <img src="/landing/logo.jpg" alt="Shift Starter Rx" className="h-10 w-auto rounded-lg sm:h-12" />
        </a>

        <nav aria-label="Sections" className="hidden items-center gap-7 lg:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-sm font-semibold text-blue-100 transition hover:text-white"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-4 lg:flex">
          {dashboardPath ? (
            <Link to={dashboardPath} className={ctaPrimary}>
              Go to dashboard
            </Link>
          ) : (
            <a href="#join" className={`${ctaPrimary} min-h-[46px]`}>
              Join the waitlist
            </a>
          )}
        </div>

        <button
          type="button"
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-white hover:bg-white/10 lg:hidden"
          aria-expanded={open}
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((v) => !v)}
        >
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            {open ? (
              <path strokeLinecap="round" d="M6 6l12 12M6 18L18 6" />
            ) : (
              <path strokeLinecap="round" d="M4 6h16M4 12h16M4 18h16" />
            )}
          </svg>
        </button>
      </div>

      {open && (
        <div className="border-t border-white/10 bg-brand-navy lg:hidden">
          <nav aria-label="Mobile" className="mx-auto flex max-w-7xl flex-col px-4 py-3">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={close}
                className="rounded-lg px-3 py-3 text-base font-semibold text-blue-100 hover:bg-white/10 hover:text-white"
              >
                {link.label}
              </a>
            ))}
            <div className="mt-3 border-t border-white/10 pt-4">
              {dashboardPath ? (
                <Link to={dashboardPath} className={`${ctaPrimary} w-full`}>
                  Go to dashboard
                </Link>
              ) : (
                <a href="#join" onClick={close} className={`${ctaPrimary} w-full`}>
                  Join the waitlist
                </a>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
