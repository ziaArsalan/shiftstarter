import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge } from "@shared/components/Badge";
import { WORKER_ROLE_LABELS } from "@shared/lib/types";
import {
  formatCents,
  formatRate,
  formatShiftWindow,
  hoursBetween,
  isEmergency,
  type ChainBrand,
  type Shift,
} from "../../lib/marketplace";

/** Chain logo, or a monogram for independents / a broken logo URL. */
export function ChainLogo({
  chain,
  fallbackName,
  size = "md",
}: {
  chain: ChainBrand | null;
  fallbackName: string;
  size?: "sm" | "md" | "lg";
}) {
  // Remember which URL failed so a corrected logoUrl is retried.
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const dims = size === "lg" ? "h-14 w-14 text-lg" : size === "sm" ? "h-8 w-8 text-xs" : "h-11 w-11 text-sm";
  const name = chain?.name ?? fallbackName;
  if (chain?.logoUrl && brokenUrl !== chain.logoUrl) {
    return (
      <img
        src={chain.logoUrl}
        alt={`${chain.name} logo`}
        onError={() => setBrokenUrl(chain.logoUrl)}
        className={`${dims} shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-1`}
      />
    );
  }
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <span
      aria-hidden="true"
      className={`${dims} inline-flex shrink-0 items-center justify-center rounded-lg bg-brand-navy font-bold text-white`}
    >
      {initials || "Rx"}
    </span>
  );
}

/** Total reward pill: base + boost (ADR-015). */
export function RewardPill({ totalCents, boostCents }: { totalCents: number; boostCents: number }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-semibold text-green-800"
      title={boostCents > 0 ? `Includes a ${formatCents(boostCents)} boost from the pharmacy` : "Base shift reward"}
    >
      {formatCents(totalCents)} reward{boostCents > 0 ? " · boosted" : ""}
    </span>
  );
}

/** Worker-facing listing card: chain logo, role, date/time, rate, distance, total reward. */
export function ShiftCard({ shift, to }: { shift: Shift; to: string }) {
  const hours = hoursBetween(shift.startAt, shift.endAt);
  return (
    <Link
      to={to}
      className="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-blue hover:shadow"
    >
      <div className="flex gap-3">
        <ChainLogo chain={shift.chain} fallbackName={shift.organization.name} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-semibold text-brand-navy">{WORKER_ROLE_LABELS[shift.roleRequired]}</p>
              <p className="truncate text-sm text-slate-600">
                {shift.chain?.name ?? shift.organization.name} · {shift.location.city}
              </p>
            </div>
            <p className="shrink-0 text-right text-lg font-bold text-brand-navy">{formatRate(shift.hourlyRate)}</p>
          </div>
          <p className="mt-1 text-sm text-slate-700">{formatShiftWindow(shift.startAt, shift.endAt)}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <RewardPill totalCents={shift.totalRewardCents} boostCents={shift.rewardBoostCents} />
            {shift.assignable && isEmergency(shift) && (
              <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700">Emergency</span>
            )}
            <span>{hours} h</span>
            {shift.distanceKm !== null && <span>· {shift.distanceKm} km away</span>}
            {!shift.assignable && <Badge status="EXPIRED" label="No longer open" />}
          </div>
        </div>
      </div>
    </Link>
  );
}

/** Read-only list of a shift's (or booking's) negotiable terms. */
export function TermsSummary({
  rate,
  startAt,
  endAt,
  assistantOnSite,
  technicianOnSite,
  commuteReimbursementCents,
  accommodationReimbursementCents,
}: {
  rate: number;
  startAt: string;
  endAt: string;
  assistantOnSite: boolean;
  technicianOnSite: boolean;
  commuteReimbursementCents: number;
  accommodationReimbursementCents: number;
}) {
  const rows: Array<[string, string]> = [
    ["Rate", formatRate(rate)],
    ["When", formatShiftWindow(startAt, endAt)],
    ["Hours", `${hoursBetween(startAt, endAt)} h`],
    ["Assistant on site", assistantOnSite ? "Yes" : "No"],
    ["Technician on site", technicianOnSite ? "Yes" : "No"],
    ["Commute (round trip)", commuteReimbursementCents > 0 ? formatCents(commuteReimbursementCents) : "Not offered"],
    ["Accommodation", accommodationReimbursementCents > 0 ? formatCents(accommodationReimbursementCents) : "Not offered"],
  ];
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 border-b border-slate-100 pb-1">
          <dt className="text-slate-500">{k}</dt>
          <dd className="text-right font-medium text-brand-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-brand-navy">{title}</h1>
        {subtitle && <p className="mt-1 text-slate-600">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center text-sm text-slate-500">
      {children}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
      {message}
    </div>
  );
}
