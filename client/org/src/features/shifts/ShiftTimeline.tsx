import { useQuery } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Spinner } from "@shared/components/Spinner";
import { formatDateTime, TERM_LABELS, type ShiftEvent, type Terms } from "../../lib/marketplace";

const ACTIONS: Record<string, string> = {
  SHIFT_CREATED: "created the shift",
  SHIFT_PUBLISHED: "published the shift",
  SHIFT_UPDATED: "edited the shift",
  SHIFT_CANCELLED: "cancelled the shift",
  APPLIED: "applied",
  APPLICATION_WITHDRAWN: "withdrew their application",
  APPLICATION_REJECTED: "rejected an applicant",
  APPLICATION_VOIDED: "closed an application",
  CHANGE_REQUESTED: "requested changes",
  CHANGE_COUNTERED: "sent a counter offer",
  CHANGE_ACCEPTED: "accepted the changes",
  CHANGE_DECLINED: "declined the changes",
  CHANGE_WITHDRAWN: "withdrew a change request",
  CHANGE_VOIDED: "closed a change request",
  CHANGE_EXPIRED: "expired a change request",
  ASSIGNED: "assigned the shift",
  BOOKING_CHECKED_IN: "checked in",
  BOOKING_COMPLETED: "marked the shift completed",
  BOOKING_CANCELLED: "cancelled the booking",
  HOURS_CONFIRMED: "confirmed the hours",
  HOURS_QUERIED: "questioned the hours",
};

const REASONS: Record<string, string> = {
  SHIFT_FILLED: "shift filled",
  SHIFT_CANCELLED: "shift cancelled",
  TERMS_CHANGED: "shift terms changed",
  BOOKING_CANCELLED: "booking cancelled",
};

function actorName(e: ShiftEvent): string {
  if (e.actorKind === "SYSTEM" || !e.actor) return "System";
  return e.actor.fullName ?? (e.actorKind === "WORKER" ? "Worker" : "Pharmacy");
}

function detail(e: ShiftEvent): string | null {
  const d = e.data ?? {};
  const parts: string[] = [];
  const changes = (d.changes ?? d.changedTerms) as Array<keyof Terms> | undefined;
  if (Array.isArray(changes) && changes.length > 0) {
    parts.push(changes.map((k) => TERM_LABELS[k] ?? k).join(", "));
  }
  if (typeof d.reason === "string") parts.push(REASONS[d.reason] ?? d.reason);
  if (typeof d.note === "string") parts.push(`“${d.note}”`);
  if (d.withChanges === true) parts.push("with requested changes");
  if (d.viaChangeRequest === true) parts.push("on negotiated terms");
  return parts.length ? parts.join(" · ") : null;
}

/** Shift history timeline (actor, action, time) — GET /orgs/me/shifts/:id/events. */
export function ShiftTimeline({ shiftId }: { shiftId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["shift-events", shiftId],
    queryFn: () => api<{ events: ShiftEvent[] }>(`/orgs/me/shifts/${shiftId}/events`),
  });
  if (isLoading) return <Spinner className="h-5 w-5" />;
  const events = data?.events ?? [];
  if (events.length === 0) return <p className="text-sm text-slate-500">No history yet.</p>;
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5">
      {events.map((e) => {
        const extra = detail(e);
        return (
          <li key={e.id} className="relative">
            <span
              className={`absolute -left-[1.6rem] top-1 h-3 w-3 rounded-full border-2 border-white ${
                e.actorKind === "SYSTEM" ? "bg-slate-400" : e.actorKind === "WORKER" ? "bg-brand-azure" : "bg-brand-blue"
              }`}
            />
            <p className="text-sm text-brand-ink">
              <span className="font-semibold">{actorName(e)}</span> {ACTIONS[e.type] ?? e.type.toLowerCase()}
            </p>
            {extra && <p className="text-xs text-slate-500">{extra}</p>}
            <time className="text-xs text-slate-400" dateTime={e.createdAt}>
              {formatDateTime(e.createdAt)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}
