import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Badge } from "@shared/components/Badge";
import { Button } from "@shared/components/Button";
import { Card, CardTitle } from "@shared/components/Card";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";
import { formatCents, formatDate, type PaymentStatus } from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { EmptyState, ErrorBanner, PageHeader } from "../shifts/ShiftBits";
import { Pager } from "./Pager";

interface Payouts {
  enabled: boolean;
  /** CHECKING: nothing left for the worker to do, Stripe is verifying. */
  status: "NOT_STARTED" | "INCOMPLETE" | "CHECKING" | "READY";
  waitingCents: number;
  /** Null until setup is finished, or when Stripe couldn't be reached. */
  bank: { bankName: string | null; last4: string } | null;
}

interface Summary {
  waitingCents: number;
  processingCents: number;
  paidCents: number;
}

interface Payout {
  id: string;
  status: PaymentStatus;
  amountCents: number;
  payCents: number;
  reimbursementCents: number;
  pharmacyName: string;
  bookingId: string;
  shiftTitle: string;
  shiftDate: string;
}

// A failed transfer is ours to fix, so the worker sees "On hold", not "Failed".
const STATUS: Record<PaymentStatus, { label: string; tone: string }> = {
  PENDING: { label: "Processing", tone: "PENDING" },
  SUCCEEDED: { label: "Sent", tone: "SUCCEEDED" },
  FAILED: { label: "On hold", tone: "PENDING" },
  REFUNDED: { label: "Reversed", tone: "REFUNDED" },
};
const PAGE_SIZE = 20;
const CHECK_EVERY_MS = 10_000;

const HOW_IT_WORKS = [
  "Work your shift, checking in and out.",
  "The pharmacy confirms your hours, then its card is charged.",
  "We send your full pay to Stripe, which deposits it in your bank. Stripe shows the expected date.",
];

/** /worker/payouts: payout setup on Stripe's page, and pay history. */
export function PayoutsPage() {
  const { notify } = useToast();
  const [params] = useSearchParams();
  const [page, setPage] = useState(1);
  const status = useQuery({
    queryKey: ["payouts"],
    queryFn: () => api<Payouts>("/workers/me/payouts"),
    // Stripe usually finishes within minutes, and its answer can lag just after setup:
    // show the result without a refresh.
    refetchInterval: (q) => {
      const now = q.state.data?.status;
      return now === "CHECKING" || (now === "INCOMPLETE" && params.get("setup") === "done") ? CHECK_EVERY_MS : false;
    },
  });
  const history = useQuery({
    queryKey: ["worker-payments", page],
    queryFn: () => api<{ payments: Payout[]; total: number }>(`/workers/me/payments?page=${page}&pageSize=${PAGE_SIZE}`),
  });
  const summary = useQuery({ queryKey: ["worker-summary"], queryFn: () => api<Summary>("/workers/me/summary") });
  // Both open a one-time page on Stripe.
  const stripePage = useMutation({
    mutationFn: (action: "setup" | "manage") => api<{ url: string }>(`/workers/me/payouts/${action}`, { method: "POST" }),
    onSuccess: ({ url }) => window.location.assign(url),
    onError: (err) => notify(apiErrorText(err), "error"),
  });

  if (status.isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }
  if (!status.data) return <ErrorBanner message={apiErrorText(status.error)} />;
  const s = status.data;
  const rows = history.data?.payments ?? [];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Pay" subtitle="You are paid after the pharmacy confirms your hours. ShiftStarter charges you no fees." />
      {params.get("setup") === "expired" && (s.status === "INCOMPLETE" || s.status === "NOT_STARTED") && (
        <ErrorBanner message="That setup link expired. Continue setup to get a new one." />
      )}
      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>Bank details</CardTitle>
          {s.enabled && s.status === "READY" && <Badge status="ACTIVE" label="Ready" />}
          {s.enabled && s.status === "CHECKING" && <Badge status="PENDING" label="Checking" />}
        </div>
        {!s.enabled ? (
          <p className="text-sm text-slate-600">Payouts aren&apos;t switched on yet. We&apos;ll let you know when you can set them up.</p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 basis-full text-sm text-slate-700 sm:flex-1 sm:basis-0">
              {s.status === "READY" ? (
                <>
                  {s.bank ? (
                    <p>
                      Your pay goes to{" "}
                      <span className="font-semibold text-brand-navy">
                        {s.bank.bankName ?? "your bank account"} ending in {s.bank.last4}
                      </span>
                      .
                    </p>
                  ) : (
                    <p>Your pay goes to the bank account you gave Stripe.</p>
                  )}
                  <p className="mt-1 text-xs text-slate-500">
                    Change your account or follow a deposit on Stripe&apos;s secure page.
                  </p>
                </>
              ) : s.status === "CHECKING" ? (
                <div role="status">
                  <p>Stripe is checking your details. This usually takes a few minutes.</p>
                  <p className="mt-1 text-xs text-slate-500">
                    You don&apos;t need to do anything. This page updates by itself, and you can leave it.
                  </p>
                </div>
              ) : (
                <p>
                  {s.status === "INCOMPLETE"
                    ? "Stripe needs something more from you before you can be paid."
                    : "Add your bank details on Stripe's secure page to get paid. ShiftStarter never sees your full account number."}
                </p>
              )}
              {s.waitingCents > 0 && (
                <span className="mt-1 block font-semibold text-brand-navy">{formatCents(s.waitingCents)} is waiting to be sent.</span>
              )}
            </div>
            {s.status === "READY" ? (
              <Button variant="secondary" onClick={() => stripePage.mutate("manage")} loading={stripePage.isPending}>
                Manage on Stripe
              </Button>
            ) : s.status === "CHECKING" ? null : (
              <Button onClick={() => stripePage.mutate("setup")} loading={stripePage.isPending}>
                {s.status === "INCOMPLETE" ? "Continue setup" : "Set up payouts"}
              </Button>
            )}
          </div>
        )}
      </Card>

      {s.enabled && summary.data && (
        <dl className="grid gap-3 sm:grid-cols-3">
          <Total label="Waiting for hours" cents={summary.data.waitingCents} />
          <Total label="Processing" cents={summary.data.processingCents} />
          <Total label="Paid" cents={summary.data.paidCents} />
        </dl>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-brand-navy">Pay history</h2>
        {history.isError && <ErrorBanner message={apiErrorText(history.error)} />}
        {history.isLoading ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <EmptyState>
            <p className="font-semibold text-brand-navy">No pay yet. Here&apos;s how it works:</p>
            <ol className="mx-auto mt-3 max-w-md list-decimal space-y-1.5 pl-5 text-left text-slate-600">
              {HOW_IT_WORKS.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ol>
            <Link to="/worker/shifts" className="mt-4 inline-block font-semibold text-brand-blue hover:underline">
              Find a shift
            </Link>
          </EmptyState>
        ) : (
          rows.map((p) => (
            <Card key={p.id} className="!p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link to={`/worker/bookings/${p.bookingId}`} className="font-semibold text-brand-navy hover:underline">
                    {p.shiftTitle}
                  </Link>
                  <p className="text-sm text-slate-600">
                    {p.pharmacyName} · {formatDate(p.shiftDate)}
                  </p>
                  {p.reimbursementCents > 0 && (
                    <p className="text-xs text-slate-500">
                      Pay {formatCents(p.payCents)} + reimbursements {formatCents(p.reimbursementCents)}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-brand-navy">{formatCents(p.amountCents)}</span>
                  <Badge status={STATUS[p.status].tone} label={STATUS[p.status].label} />
                </div>
              </div>
            </Card>
          ))
        )}
        <Pager page={page} pageSize={PAGE_SIZE} total={history.data?.total ?? 0} onPage={setPage} />
      </section>
    </div>
  );
}

function Total({ label, cents }: { label: string; cents: number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="mt-1 text-xl font-bold text-brand-navy">{formatCents(cents)}</dd>
    </div>
  );
}
