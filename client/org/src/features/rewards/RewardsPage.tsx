import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { Card, CardTitle } from "@shared/components/Card";
import { Modal } from "@shared/components/Modal";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";
import { formatCents, formatDate, formatDateTime } from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { EmptyState, ErrorBanner, PageHeader } from "../shifts/ShiftBits";

/**
 * Shift Rewards (ADR-015) — balance, history and pull-only redemption.
 * `worker` = the worker's own account; `organization` = the pharmacy account
 * (OWNER only; the route is wrapped in RequireOrgOwner and the API re-checks).
 * No expiry is shown anywhere: balances never expire (ADR-015).
 */

export type RewardHolder = "worker" | "organization";
type LineType = "EARN" | "BOOST" | "REDEEM" | "REVERSAL" | "ADJUST" | "SIGNUP_BONUS";
type RedemptionStatus = "REQUESTED" | "SENT" | "CANCELLED";

interface ShiftRef {
  bookingId: string;
  shiftId: string;
  shiftTitle: string;
  shiftDate: string;
  locationName: string;
  city: string;
}

interface RewardLine {
  id: string;
  type: LineType;
  amountCents: number;
  createdAt: string;
  reason: string | null;
  note: string | null;
  shift: ShiftRef | null;
  reverses: { id: string; type: LineType } | null;
  redemption: { id: string; sentAt: string | null; externalRef: string | null } | null;
}

interface Redemption {
  id: string;
  amountCents: number;
  status: RedemptionStatus;
  requestedAt: string;
  sentAt: string | null;
  cancelReason: string | null;
}

interface RewardsResponse {
  account: {
    holderType: "WORKER" | "ORGANIZATION";
    balanceCents: number;
    heldCents: number;
    availableCents: number;
    minRedeemCents: number;
    canRequestRedemption: boolean;
  };
  openRedemption: Redemption | null;
  redemptions: Redemption[];
  history: RewardLine[];
  total: number;
}

/** One history row: a shift's EARN + BOOST are merged (base + boost = total). */
type HistoryEntry =
  | { kind: "shift"; key: string; shift: ShiftRef | null; base: number; boost: number; at: string }
  | { kind: "line"; key: string; line: RewardLine };

function groupHistory(lines: RewardLine[]): HistoryEntry[] {
  const entries: HistoryEntry[] = [];
  const byBooking = new Map<string, Extract<HistoryEntry, { kind: "shift" }>>();
  for (const line of lines) {
    if ((line.type === "EARN" || line.type === "BOOST") && line.shift) {
      let entry = byBooking.get(line.shift.bookingId);
      if (!entry) {
        entry = { kind: "shift", key: `s-${line.shift.bookingId}`, shift: line.shift, base: 0, boost: 0, at: line.createdAt };
        byBooking.set(line.shift.bookingId, entry);
        entries.push(entry);
      }
      if (line.type === "EARN") entry.base += line.amountCents;
      else entry.boost += line.amountCents;
    } else {
      entries.push({ kind: "line", key: line.id, line });
    }
  }
  return entries;
}

function Amount({ cents }: { cents: number }) {
  return (
    <span className={`shrink-0 font-semibold ${cents < 0 ? "text-red-600" : "text-green-700"}`}>
      {cents < 0 ? "−" : "+"}
      {formatCents(Math.abs(cents))}
    </span>
  );
}

function ShiftLine({ shift }: { shift: ShiftRef | null }) {
  if (!shift) return null;
  return (
    <span className="block text-xs text-slate-500">
      {shift.shiftTitle} · {formatDate(shift.shiftDate)} · {shift.locationName}, {shift.city}
    </span>
  );
}

function LineRow({ line }: { line: RewardLine }) {
  let title = "";
  let detail: string | null = null;
  switch (line.type) {
    case "SIGNUP_BONUS":
      title = "Welcome bonus — $5 when verified";
      detail = line.note;
      break;
    case "REVERSAL":
      title = line.reverses?.type === "BOOST" ? "Boost reversed" : "Shift reward reversed";
      detail = line.reason;
      break;
    case "REDEEM":
      title = "Gift card sent";
      detail = line.redemption?.sentAt ? `Sent ${formatDate(line.redemption.sentAt)}` : null;
      break;
    case "ADJUST":
      title = "Adjustment by ShiftStarter";
      detail = line.note;
      break;
    default:
      title = line.type === "BOOST" ? "Boost" : "Reward";
  }
  return (
    <li className="flex items-start justify-between gap-3 px-4 py-3">
      <span className="min-w-0">
        <span className="block text-sm font-medium text-brand-navy">{title}</span>
        <ShiftLine shift={line.shift} />
        {detail && <span className="block text-xs text-slate-500">{detail}</span>}
        <span className="block text-xs text-slate-400">{formatDateTime(line.createdAt)}</span>
      </span>
      <Amount cents={line.amountCents} />
    </li>
  );
}

const STATUS_TEXT: Record<RedemptionStatus, string> = {
  REQUESTED: "Waiting to be sent",
  SENT: "Sent",
  CANCELLED: "Cancelled",
};

export function RewardsPage({ holder }: { holder: RewardHolder }) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [confirming, setConfirming] = useState(false);
  const key = ["rewards", holder];

  const query = useQuery({ queryKey: key, queryFn: () => api<RewardsResponse>(`/rewards/${holder}`) });

  const request = useMutation({
    mutationFn: () => api(`/rewards/${holder}/redemptions`, { method: "POST" }),
    onSuccess: () => {
      setConfirming(false);
      notify("Redemption requested. We'll let you know when your gift card is sent.", "success");
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onError: (err) => notify(apiErrorText(err), "error"),
  });

  const data = query.data;
  const acc = data?.account;
  const isOrg = holder === "organization";
  const entries = data ? groupHistory(data.history) : [];
  const shortBy = acc ? Math.max(0, acc.minRedeemCents - acc.balanceCents) : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={isOrg ? "Pharmacy rewards" : "Shift Rewards"}
        subtitle={
          isOrg
            ? "Your pharmacy earns a reward for every completed and paid shift. Any owner can redeem it."
            : "You earn a reward for every completed shift once the pharmacy's payment goes through."
        }
      />
      {query.isError && <ErrorBanner message={apiErrorText(query.error)} />}

      {query.isLoading || !acc ? (
        !query.isError && (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        )
      ) : (
        <>
          {!isOrg && acc.balanceCents === 0 && (
            <Card>
              <div className="flex items-start gap-3">
                <span className="mt-0.5 text-2xl">🎁</span>
                <div>
                  <p className="text-sm font-semibold text-brand-navy">$5 welcome bonus — pending</p>
                  <p className="text-sm text-slate-600">
                    You'll receive a $5.00 Shift Reward once a ShiftStarter admin verifies your registration.
                    The bonus will appear in your balance below.
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    The $50 minimum to redeem still applies — this bonus alone cannot be cashed out.
                  </p>
                </div>
              </div>
            </Card>
          )}

          <Card>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <p className="text-sm text-slate-500">Balance</p>
                <p className={`text-3xl font-bold ${acc.balanceCents < 0 ? "text-red-600" : "text-brand-navy"}`}>
                  {formatCents(acc.balanceCents)}
                </p>
              </div>
              <div>
                <p className="text-sm text-slate-500">Available to redeem</p>
                <p className="text-xl font-semibold text-brand-navy">{formatCents(Math.max(0, acc.availableCents))}</p>
                {acc.heldCents > 0 && (
                  <p className="text-xs text-slate-500">{formatCents(acc.heldCents)} held for your request</p>
                )}
              </div>
              <div>
                <p className="text-sm text-slate-500">Minimum to redeem</p>
                <p className="text-xl font-semibold text-brand-navy">{formatCents(acc.minRedeemCents)}</p>
              </div>
            </div>

            <div className="mt-5 border-t border-slate-100 pt-4">
              {data.openRedemption ? (
                <p className="text-sm text-slate-700">
                  You asked to redeem <strong>{formatCents(data.openRedemption.amountCents)}</strong> on{" "}
                  {formatDate(data.openRedemption.requestedAt)}. ShiftStarter will send your Tango Card gift card and
                  notify you.
                </p>
              ) : acc.canRequestRedemption ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-slate-700">Redeem your balance for a Tango Card gift card.</p>
                  <Button onClick={() => setConfirming(true)}>Redeem {formatCents(acc.balanceCents)}</Button>
                </div>
              ) : (
                <p className="text-sm text-slate-600">
                  {acc.balanceCents < 0
                    ? "Your balance is below zero after a reversal. You can redeem again once it reaches the minimum."
                    : `Earn ${formatCents(shortBy)} more to reach the ${formatCents(acc.minRedeemCents)} minimum.`}
                </p>
              )}
            </div>
          </Card>

          {data.redemptions.length > 0 && (
            <Card>
              <CardTitle>Redemptions</CardTitle>
              <ul className="mt-2 divide-y divide-slate-100">
                {data.redemptions.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span>
                      {formatCents(r.amountCents)} · requested {formatDate(r.requestedAt)}
                      {r.sentAt && ` · sent ${formatDate(r.sentAt)}`}
                      {r.cancelReason && <span className="block text-xs text-slate-500">Reason: {r.cancelReason}</span>}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        r.status === "SENT"
                          ? "bg-green-100 text-green-800"
                          : r.status === "CANCELLED"
                            ? "bg-slate-100 text-slate-600"
                            : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {STATUS_TEXT[r.status]}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-brand-navy">History</h2>
            {entries.length === 0 ? (
              <EmptyState>
                No rewards yet.{" "}
                {isOrg ? (
                  <Link className="text-brand-blue underline" to="/org/shifts/new">
                    Post a shift
                  </Link>
                ) : (
                  <Link className="text-brand-blue underline" to="/worker/shifts">
                    Find a shift
                  </Link>
                )}{" "}
                to start earning.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                {entries.map((e) =>
                  e.kind === "line" ? (
                    <LineRow key={e.key} line={e.line} />
                  ) : (
                    <li key={e.key} className="flex items-start justify-between gap-3 px-4 py-3">
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-brand-navy">Completed shift</span>
                        <ShiftLine shift={e.shift} />
                        {e.boost > 0 && (
                          <span className="block text-xs text-slate-500">
                            {formatCents(e.base)} reward + {formatCents(e.boost)} boost
                          </span>
                        )}
                        <span className="block text-xs text-slate-400">{formatDateTime(e.at)}</span>
                      </span>
                      <Amount cents={e.base + e.boost} />
                    </li>
                  ),
                )}
              </ul>
            )}
          </section>
        </>
      )}

      {confirming && acc && (
        <Modal
          title="Redeem rewards"
          onClose={() => setConfirming(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                Not now
              </Button>
              <Button onClick={() => request.mutate()} loading={request.isPending}>
                Request {formatCents(acc.balanceCents)}
              </Button>
            </>
          }
        >
          <p className="text-sm text-slate-700">
            You're asking to redeem your full balance of <strong>{formatCents(acc.balanceCents)}</strong> as a Tango
            Card gift card. ShiftStarter sends it by hand, and you'll get a notification when it's sent.
          </p>
        </Modal>
      )}
    </div>
  );
}
