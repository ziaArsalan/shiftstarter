import { useState } from "react";
import { api } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { FormField } from "@shared/components/FormField";
import { Textarea } from "@shared/components/Input";
import { Modal } from "@shared/components/Modal";
import { useToast } from "@shared/components/Toast";
import { formatCents, formatDateTime, type Booking, type BookingPayment, type HoursAction } from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { ErrorBanner } from "../shifts/ShiftBits";

function statusText(p: BookingPayment, scope: "worker" | "org"): string {
  if (p.waivedAt) return "ShiftStarter reviewed the hours. No payment will be taken for this shift.";
  if (!p.confirmedAt && p.queriedAt) {
    return scope === "org"
      ? "You questioned these hours. ShiftStarter will review them, or you can still confirm."
      : "The pharmacy questioned these hours. ShiftStarter will review them before you are paid.";
  }
  if (!p.confirmedAt) {
    return scope === "org"
      ? `Confirm the agreed hours to pay for this shift. Automatic confirmation: ${formatDateTime(p.confirmBy)}`
      : `Waiting for the pharmacy to confirm your hours. Automatic confirmation: ${formatDateTime(p.confirmBy)}`;
  }
  if (scope === "org") {
    switch (p.chargeStatus) {
      case "SUCCEEDED":
        return "Paid. Thank you.";
      case "FAILED":
        return "The payment failed. The owner can fix it in Billing.";
      case "REFUNDED":
        return "This payment was returned.";
      default:
        return "Hours confirmed. The payment is processing.";
    }
  }
  switch (p.payoutStatus) {
    case "SUCCEEDED":
      return "Your pay has been sent. Your bank sets the arrival date, and a first payout can take longer.";
    case "REFUNDED":
      return "This pay was reversed. Contact support if this looks wrong.";
    default:
      return "Hours confirmed. Your pay is being processed.";
  }
}

/** Hours confirmation and payment state of a completed booking. */
export function BookingPaymentPanel({
  booking: b,
  scope,
  onChanged,
}: {
  booking: Booking;
  scope: "worker" | "org";
  onChanged: () => void;
}) {
  const { notify } = useToast();
  const [dialog, setDialog] = useState<HoursAction | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const p = b.payment;
  if (!p) return null;
  const amounts = p.breakdown;

  function open(action: HoursAction) {
    setDialog(action);
    setNote("");
    setError(null);
  }

  async function submit() {
    if (!dialog) return;
    if (dialog === "QUERY_HOURS" && !note.trim()) {
      setError("Say what is wrong with the hours.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api(`/bookings/${b.id}`, { method: "PATCH", body: { action: dialog, note: note.trim() || undefined } });
      notify(dialog === "CONFIRM_HOURS" ? "Hours confirmed" : "Sent to ShiftStarter for review", "success");
      setDialog(null);
      onChanged();
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 rounded-lg border border-slate-200 bg-surface-muted p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-brand-navy">{scope === "org" ? "Payment" : "Your pay"}</p>
        <p className="text-sm font-semibold text-brand-navy">
          {formatCents(scope === "org" && amounts ? amounts.totalCents : p.workerCents)}
        </p>
      </div>
      <p className="mt-1 text-sm text-slate-600">{statusText(p, scope)}</p>
      {b.allowedHoursActions.length > 0 && (
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          {b.allowedHoursActions.includes("QUERY_HOURS") && (
            <Button variant="secondary" onClick={() => open("QUERY_HOURS")}>
              Something&apos;s wrong
            </Button>
          )}
          <Button variant="success" onClick={() => open("CONFIRM_HOURS")}>
            Confirm hours
          </Button>
        </div>
      )}

      {dialog && (
        <Modal
          title={dialog === "CONFIRM_HOURS" ? "Confirm hours and pay" : "What is wrong with the hours?"}
          onClose={() => setDialog(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDialog(null)}>
                Back
              </Button>
              <Button onClick={submit} loading={busy}>
                {dialog === "CONFIRM_HOURS" && amounts ? `Confirm and pay ${formatCents(amounts.totalCents)}` : "Send for review"}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {dialog === "CONFIRM_HOURS" && amounts ? (
              <>
                <p className="text-sm text-slate-700">
                  Your saved card is charged now for {b.worker.fullName ?? "the worker"}&apos;s shift,{" "}
                  {formatDateTime(b.agreedStartAt)} to {formatDateTime(b.agreedEndAt)}
                </p>
                <Breakdown amounts={amounts} />
              </>
            ) : (
              <>
                <p className="text-sm text-slate-700">
                  Your card won&apos;t be charged while ShiftStarter reviews this. The worker is told that you questioned
                  the hours.
                </p>
                <FormField label="Details" htmlFor="hours-note">
                  <Textarea id="hours-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
                </FormField>
              </>
            )}
            {error && <ErrorBanner message={error} />}
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Line-by-line amounts, also used in the payment history. Zero lines are left out. */
export function Breakdown({ amounts: a }: { amounts: NonNullable<BookingPayment["breakdown"]> }) {
  const lines: Array<[string, number]> = [
    ["Shift pay", a.payCents],
    ["Reimbursements", a.reimbursementCents],
    ["Reward boost", a.boostCents],
    ["ShiftStarter fee (1 hour)", a.platformFeeCents],
    ["Tax", a.taxCents],
  ];
  return (
    <dl className="space-y-1 text-sm text-slate-700">
      {lines
        .filter(([, cents]) => cents > 0)
        .map(([label, cents]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt>{label}</dt>
            <dd>{formatCents(cents)}</dd>
          </div>
        ))}
      <div className="flex justify-between gap-4 border-t border-slate-200 pt-1 font-semibold text-brand-navy">
        <dt>Total</dt>
        <dd>{formatCents(a.totalCents)}</dd>
      </div>
    </dl>
  );
}
