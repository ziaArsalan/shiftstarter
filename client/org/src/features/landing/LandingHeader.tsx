import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "./Icon";
import { ctaPrimary } from "./styles";

const NAV_LINKS = [
  { href: "#workers", label: "For workers" },
  { href: "#pharmacies", label: "For pharmacies" },
  { href: "#why", label: "Why ShiftStarter" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#faq", label: "FAQ" },
];

/** Sticky marketing header: anchor nav on desktop, a toggled panel on small screens. */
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
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    // The mobile panel is only reachable below `lg`; close it if the viewport grows past that.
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
      className={`sticky top-0 z-40 border-b bg-white/90 backdrop-blur transition-shadow ${
        scrolled || open ? "border-slate-200 shadow-sm" : "border-transparent"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:h-20">
        <a href="#top" className="shrink-0 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-azure" onClick={close}>
          <img src="/shiftstarter-logo.png" alt="ShiftStarter" className="h-10 w-auto sm:h-12" />
        </a>

        <nav aria-label="Main" className="hidden items-center gap-7 lg:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-sm font-semibold text-brand-navy transition hover:text-brand-blue"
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
            <>
              <Link to="/login" className="text-sm font-semibold text-brand-navy hover:text-brand-blue">
                Log in
              </Link>
              <Link to="/register" className={ctaPrimary}>
                Get started
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-brand-navy hover:bg-surface-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-azure lg:hidden"
          aria-expanded={open}
          aria-controls="landing-mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((value) => !value)}
        >
          <Icon name={open ? "close" : "menu"} className="h-6 w-6" />
        </button>
      </div>

      {open && (
        <div id="landing-mobile-nav" className="border-t border-slate-200 bg-white lg:hidden">
          <nav aria-label="Mobile" className="mx-auto flex max-w-6xl flex-col px-4 py-3">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={close}
                className="rounded-lg px-3 py-3 text-base font-semibold text-brand-navy hover:bg-surface-muted"
              >
                {link.label}
              </a>
            ))}
            <div className="mt-3 flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row">
              {dashboardPath ? (
                <Link to={dashboardPath} className={`${ctaPrimary} w-full`}>
                  Go to dashboard
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="inline-flex w-full items-center justify-center rounded-full border border-slate-300 px-5 py-2.5 text-sm font-semibold text-brand-navy hover:bg-surface-muted"
                  >
                    Log in
                  </Link>
                  <Link to="/register" className={`${ctaPrimary} w-full`}>
                    Get started
                  </Link>
                </>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
