import type { ReactNode } from "react";

export type IconName =
  | "arrowRight"
  | "bell"
  | "bolt"
  | "building"
  | "calendar"
  | "check"
  | "chevronDown"
  | "clock"
  | "close"
  | "dollar"
  | "eye"
  | "gift"
  | "mapPin"
  | "menu"
  | "shieldCheck"
  | "sliders"
  | "timeline"
  | "users";

const paths: Record<IconName, ReactNode> = {
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  bell: <path d="M6 16v-5a6 6 0 1 1 12 0v5l1.5 2h-15L6 16zM10 20a2 2 0 0 0 4 0" />,
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" />,
  building: (
    <path d="M5 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M15 10h3a1 1 0 0 1 1 1v10M3 21h18M8.5 8h3M8.5 12h3M8.5 16h3" />
  ),
  calendar: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 10h16M8 3v4M16 3v4" />
    </>
  ),
  check: <path d="M5 12.5 9.5 17 19 7.5" />,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
  dollar: (
    <path d="M12 3v18M16.5 7.5c-.8-1.3-2.4-2-4.5-2-2.5 0-4.2 1.2-4.2 3.1 0 4.4 9 2 9 6.5 0 2-1.8 3.4-4.8 3.4-2.3 0-4.1-.8-5-2.3" />
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  gift: (
    <path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1.5-3-5-3.5-5-1.5S9.500 7 12 7zM12 7c1.500-3 5-3.500 5-1.500S14.500 7 12 7z" />
  ),
  mapPin: (
    <>
      <path d="M12 21s-6.500-5.600-6.500-11a6.500 6.500 0 1 1 13 0c0 5.400-6.500 11-6.500 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  shieldCheck: (
    <path d="M12 3l7 3v5.500c0 4.400-2.900 8.200-7 9.500-4.100-1.300-7-5.100-7-9.500V6l7-3zM9 12l2.200 2.200L15.200 10" />
  ),
  sliders: (
    <>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </>
  ),
  timeline: <path d="M4 6h3M4 12h3M4 18h3M11 6h9M11 12h9M11 18h6" />,
  users: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 19c0-3.300 2.700-5.500 6-5.500s6 2.200 6 5.500M16 5.200a3 3 0 0 1 0 5.600M17.500 13.800c2.100.600 3.500 2.400 3.500 5.200" />
    </>
  ),
};

/** Decorative inline icon. Always paired with visible text, so it is hidden from screen readers. */
export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {paths[name]}
    </svg>
  );
}
