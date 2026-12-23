import type { VerificationStatus, UserStatus } from "../lib/types";

const green = "bg-green-100 text-green-800";
const amber = "bg-amber-100 text-amber-800";
const red = "bg-red-100 text-red-800";
const blue = "bg-blue-100 text-blue-800";
const slate = "bg-slate-100 text-slate-700";

const styles: Record<string, string> = {
  PENDING: amber,
  APPROVED: green,
  REJECTED: red,
  ACTIVE: green,
  SUSPENDED: red,
  // Marketplace (M3): shifts, applications, change requests, bookings.
  DRAFT: slate,
  OPEN: blue,
  FILLED: green,
  CANCELLED: red,
  COMPLETED: green,
  EXPIRED: slate,
  ACCEPTED: green,
  WITHDRAWN: slate,
  VOIDED: slate,
  DECLINED: red,
  COUNTERED: amber,
  CONFIRMED: green,
  CHECKED_IN: blue,
  NO_SHOW: red,
  // Reward redemptions (M3b).
  REQUESTED: amber,
  SENT: green,
  // Payments (M4).
  SUCCEEDED: green,
  FAILED: red,
  REFUNDED: slate,
  DISPUTED: amber,
};

/**
 * Status pill. `label` overrides the displayed text (the colour still follows
 * `status`); by default the status is shown with underscores as spaces.
 */
export function Badge({
  status,
  label,
}: {
  status: VerificationStatus | UserStatus | string;
  label?: string;
}) {
  const cls = styles[status] ?? slate;
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      {label ?? status.replace(/_/g, " ")}
    </span>
  );
}
