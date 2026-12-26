import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "@shared/lib/api";
import { Badge } from "@shared/components/Badge";
import { Button } from "@shared/components/Button";
import { useToast } from "@shared/components/Toast";
import { WORKER_ROLE_LABELS } from "@shared/lib/types";
import {
  bookingTerms,
  formatCents,
  formatDateTime,
  type Booking,
  type BookingAction,
} from "../../lib/marketplace";
import { readLocation } from "../../lib/location";
import { apiErrorText } from "../../lib/errors";
import { ChainLogo, ErrorBanner, TermsSummary } from "../shifts/ShiftBits";
import { TermsDiff } from "../changeRequests/TermsDiff";
import { BookingPaymentPanel } from "../payments/BookingPaymentPanel";
import { ProposeChangesModal } from "../changeRequests/ProposeChangesModal";

export type BookingScope = "worker" | "org";

const ACTION_LABELS: Record<BookingAction, string> = {
  CHECK_IN: "Check in",
  COMPLETE: "Mark completed",
  CANCEL: "Cancel booking",
};

const CONFIRM: Record<BookingAction, string | null> = {
  CHECK_IN: null,
  COMPLETE: "Mark this shift as completed?",
  CANCEL: "Cancel this booking? The shift will be closed and the other side notified.",
};

/**
 * One booking with its AGREED terms (the snapshot — never the posting's
 * current terms) and the caller's actions. Worker side: check-in / complete /
 * cancel, and accept or decline an owner change request. Org side: complete /
 * cancel and request a change (worker must accept; ADR-017).
 */
export function BookingCard({
  booking: b,
  scope,
  onChanged,
  showLink = true,
}: {
  booking: Booking;
  scope: BookingScope;
  onChanged: () => void;
  showLink?: boolean;
}) {
  const { notify } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [proposing, setProposing] = useState(false);
  const agreed = bookingTerms(b);
  const open = b.openChangeRequest;
  const counterpart =
    scope === "worker" ? (b.shift.chain?.name ?? b.shift.organization.name) : (b.worker.fullName ?? "Worker");

  async function run(key: string, fn: () => Promise<unknown>, success: string) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      notify(success, "success");
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setBusy(null);
      onChanged();
    }
  }

  function act(action: BookingAction) {
    const confirmText = CONFIRM[action];
    let note: string | undefined;
    if (action === "CANCEL") {
      const reason = window.prompt(`${confirmText}\n\nReason (optional):`);
      if (reason === null) return;
      note = reason.trim() || undefined;
    } else if (confirmText && !window.confirm(confirmText)) {
      return;
    }
    void run(
      action,
      async () => {
        const location = action === "CHECK_IN" ? await readLocation() : undefined;
        await api(`/bookings/${b.id}`, { method: "PATCH", body: { action, note, location } });
      },
      action === "CHECK_IN" ? "Checked in" : action === "COMPLETE" ? "Shift completed" : "Booking cancelled",
    );
  }

  function respond(action: "ACCEPT" | "DECLINE" | "WITHDRAW") {
    if (!open) return;
    void run(
      action,
      () => api(`/change-requests/${open.id}`, { method: "PATCH", body: { action } }),
      action === "ACCEPT"
        ? "Change accepted. Your booking has the new terms."
        : action === "DECLINE"
          ? "Change declined. Your booking stays as it was."
          : "Change request withdrawn",
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <ChainLogo chain={b.shift.chain} fallbackName={b.shift.organization.name} />
          <div className="min-w-0">
            <p className="truncate font-semibold text-brand-navy">{b.shift.title}</p>
            <p className="text-sm text-slate-600">
              {scope === "worker"
                ? `${counterpart} · ${b.shift.location.name}, ${b.shift.location.city}`
                : `${counterpart} · ${WORKER_ROLE_LABELS[b.worker.workerRole]}`}
            </p>
            {scope === "org" && (b.worker.email || b.worker.phone) && (
              <p className="text-xs text-slate-500">{[b.worker.email, b.worker.phone].filter(Boolean).join(" · ")}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge status={b.status} />
          {showLink && (
            <Link
              to={`/${scope === "worker" ? "worker" : "org"}/bookings/${b.id}`}
              className="text-sm font-semibold text-brand-blue hover:underline"
            >
              Details
            </Link>
          )}
        </div>
      </div>

      <div className="mt-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Agreed terms</p>
        <TermsSummary
          rate={agreed.hourlyRate}
          startAt={agreed.startAt}
          endAt={agreed.endAt}
          assistantOnSite={agreed.assistantOnSite}
          technicianOnSite={agreed.technicianOnSite}
          commuteReimbursementCents={agreed.commuteReimbursementCents}
          accommodationReimbursementCents={agreed.accommodationReimbursementCents}
        />
        <p className="mt-2 text-sm text-slate-600">
          Shift reward: <span className="font-semibold">{formatCents(b.totalRewardCents)}</span>
          {b.rewardBoostCents > 0 && <> (includes a {formatCents(b.rewardBoostCents)} boost)</>}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Booked {formatDateTime(b.confirmedAt)}
          {b.checkedInAt && ` · checked in ${formatDateTime(b.checkedInAt)}`}
          {b.completedAt && ` · completed ${formatDateTime(b.completedAt)}`}
          {b.cancelledAt && ` · cancelled ${formatDateTime(b.cancelledAt)}`}
        </p>
        {b.checkedInAt && <CheckInPlace booking={b} scope={scope} />}
      </div>

      {open && open.proposedBy === "ORGANIZATION" && (
        <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3">
          <p className="mb-2 text-sm font-semibold text-brand-navy">
            {scope === "worker"
              ? "The pharmacy asked to change this booking. Nothing changes unless you accept."
              : "Change requested — waiting for the worker to accept or decline."}
          </p>
          <TermsDiff original={open.baseline} proposed={open.proposedTerms} originalLabel="Current" proposedLabel="Proposed" changedOnly />
          {open.note && <p className="mt-2 text-sm text-slate-700">Note: {open.note}</p>}
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            {scope === "worker" ? (
              <>
                <Button variant="secondary" onClick={() => respond("DECLINE")} loading={busy === "DECLINE"} disabled={busy !== null}>
                  Decline
                </Button>
                <Button variant="success" onClick={() => respond("ACCEPT")} loading={busy === "ACCEPT"} disabled={busy !== null}>
                  Accept change
                </Button>
              </>
            ) : (
              <Button variant="secondary" onClick={() => respond("WITHDRAW")} loading={busy === "WITHDRAW"}>
                Withdraw request
              </Button>
            )}
          </div>
        </div>
      )}

      {!open && b.latestChangeRequest && b.latestChangeRequest.status === "DECLINED" && b.status === "CONFIRMED" && (
        <p className="mt-3 text-xs text-slate-500">
          The last requested change was declined; the booking kept its terms.
        </p>
      )}

      {showLink && (b.unreadMessages > 0 || b.review.canReview) && (
        <p className="mt-3 flex flex-wrap gap-x-4 text-sm font-semibold">
          {b.unreadMessages > 0 && (
            <Link to={`/${scope}/bookings/${b.id}`} className="text-red-700 hover:underline">
              {b.unreadMessages} new message{b.unreadMessages === 1 ? "" : "s"}
            </Link>
          )}
          {b.review.canReview && (
            <Link to={`/${scope}/bookings/${b.id}`} className="text-brand-blue hover:underline">
              Rate this shift
            </Link>
          )}
        </p>
      )}

      <BookingPaymentPanel booking={b} scope={scope} onChanged={onChanged} />

      {error && (
        <div className="mt-3">
          <ErrorBanner message={error} />
        </div>
      )}

      {(b.allowedActions.length > 0 || b.canRequestChange) && (
        <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
          {b.canRequestChange && scope === "org" && (
            <Button variant="secondary" onClick={() => setProposing(true)}>
              Request change
            </Button>
          )}
          {b.allowedActions.includes("CANCEL") && (
            <Button variant="danger" onClick={() => act("CANCEL")} loading={busy === "CANCEL"} disabled={busy !== null}>
              {ACTION_LABELS.CANCEL}
            </Button>
          )}
          {b.allowedActions.includes("CHECK_IN") && (
            <Button onClick={() => act("CHECK_IN")} loading={busy === "CHECK_IN"} disabled={busy !== null}>
              {ACTION_LABELS.CHECK_IN}
            </Button>
          )}
          {b.allowedActions.includes("COMPLETE") && (
            <Button variant="success" onClick={() => act("COMPLETE")} loading={busy === "COMPLETE"} disabled={busy !== null}>
              {ACTION_LABELS.COMPLETE}
            </Button>
          )}
        </div>
      )}
      {b.allowedActions.includes("CHECK_IN") && (
        <p className="mt-2 text-right text-xs text-slate-500">
          Your browser will ask to share your location, so the pharmacy can see you&apos;ve arrived. It&apos;s read once, and
          you can check in without it.
        </p>
      )}
      {scope === "worker" && b.status === "CONFIRMED" && !b.allowedActions.includes("CHECK_IN") && (
        <p className="mt-2 text-right text-xs text-slate-500">Check-in opens an hour before the shift starts.</p>
      )}

      {proposing && (
        <ProposeChangesModal
          title="Request a change to this booking"
          intro="The worker must accept before anything changes. If they decline, the booking stays as it is."
          baseline={agreed}
          referenceLabel="Agreed"
          submitLabel="Send request"
          onClose={() => setProposing(false)}
          onSubmit={async (changes, note) => {
            await api(`/bookings/${b.id}/change-requests`, { method: "POST", body: { changes, note } });
            notify("Change requested. The worker has been notified.", "success");
            setProposing(false);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

function CheckInPlace({ booking, scope }: { booking: Booking; scope: BookingScope }) {
  const l = booking.checkInLocation;
  if (!l) {
    return (
      <p className="mt-1 text-xs text-slate-500">
        {scope === "org" ? "The worker didn't share a location at check-in." : "You didn't share a location at check-in."}
      </p>
    );
  }
  return (
    <p className="mt-1 text-xs text-slate-500">
      Check-in location:{" "}
      <a
        href={`https://www.google.com/maps/search/?api=1&query=${l.latitude},${l.longitude}`}
        target="_blank"
        rel="noreferrer"
        className="font-semibold text-brand-blue hover:underline"
      >
        view on map
      </a>
      {l.accuracyM ? ` (accurate to about ${l.accuracyM} m)` : ""}
    </p>
  );
}
