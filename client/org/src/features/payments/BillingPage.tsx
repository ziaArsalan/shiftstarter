import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Badge } from "@shared/components/Badge";
import { Button } from "@shared/components/Button";
import { Card, CardTitle } from "@shared/components/Card";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";
import { formatCents, formatDate, formatDateTime, type PaymentStatus } from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { EmptyState, ErrorBanner, PageHeader } from "../shifts/ShiftBits";
import { Breakdown } from "./BookingPaymentPanel";
import { Pager } from "./Pager";

interface Billing {
  enabled: boolean;
  card: { brand: string | null; last4: string | null } | null;
  failedPayments: number;
}

interface Charge {
  id: string;
  status: PaymentStatus;
  amountCents: number;
  payCents: number;
  reimbursementCents: number;
  boostCents: number;
  platformFeeCents: number;
  taxCents: number;
  refundedCents: number;
  disputed: boolean;
  failureReason: string | null;
  nextAttemptAt: string | null;
  paidAt: string | null;
  createdAt: string;
  workerName: string | null;
  bookingId: string;
  shiftTitle: string;
  shiftDate: string;
  locationName: string;
}

const STATUS: Record<PaymentStatus, string> = {
  PENDING: "Processing",
  SUCCEEDED: "Paid",
  FAILED: "Failed",
  REFUNDED: "Refunded",
};
const PAGE_SIZE = 20;

/** /org/billing (OWNER only): the saved card, failed payments and history. The card is typed on Stripe's page. */
export function BillingPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [waiting, setWaiting] = useState(params.get("card") === "saved");
  const billing = useQuery({
    queryKey: ["billing"],
    queryFn: () => api<Billing>("/orgs/me/billing"),
    // Back from Stripe: its confirmation usually takes a few seconds.
    refetchInterval: waiting ? 2000 : false,
  });
  const history = useQuery({
    queryKey: ["org-payments", page],
    queryFn: () => api<{ payments: Charge[]; total: number }>(`/orgs/me/payments?page=${page}&pageSize=${PAGE_SIZE}`),
  });

  useEffect(() => {
    if (!waiting) return;
    setParams({}, { replace: true });
    const t = setTimeout(() => setWaiting(false), 20_000);
    return () => clearTimeout(t);
  }, [waiting, setParams]);

  const setup = useMutation({
    mutationFn: () => api<{ url: string }>("/orgs/me/billing/setup", { method: "POST" }),
    onSuccess: ({ url }) => window.location.assign(url),
    onError: (err) => notify(apiErrorText(err), "error"),
  });
  const retry = useMutation({
    mutationFn: (id: string) => api(`/payments/${id}/retry`, { method: "POST" }),
    onSuccess: () => notify("Trying the payment again", "success"),
    onError: (err) => notify(apiErrorText(err), "error"),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["billing"] });
      void queryClient.invalidateQueries({ queryKey: ["org-payments"] });
    },
  });

  if (billing.isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }
  if (!billing.data) return <ErrorBanner message={apiErrorText(billing.error)} />;
  const { enabled, card, failedPayments } = billing.data;
  const rows = history.data?.payments ?? [];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Billing" subtitle="Your card is charged after a shift is completed and its hours are confirmed." />
      {failedPayments > 0 && (
        <ErrorBanner
          message={`${failedPayments} payment${failedPayments === 1 ? "" : "s"} failed. You can't book new workers until ${failedPayments === 1 ? "it is" : "they are"} paid.`}
        />
      )}
      <Card>
        <CardTitle>Payment card</CardTitle>
        {!enabled ? (
          <p className="text-sm text-slate-600">Card payments aren&apos;t switched on yet. You can post and book shifts as usual.</p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-700">
              {card ? (
                <>
                  <span className="font-semibold capitalize">{card.brand ?? "Card"}</span> ending in {card.last4 ?? "····"}
                </>
              ) : waiting ? (
                "Saving your card…"
              ) : (
                "Add a card before booking a worker. You enter it on Stripe's secure page."
              )}
            </p>
            <Button variant={card ? "secondary" : "primary"} onClick={() => setup.mutate()} loading={setup.isPending}>
              {card ? "Change card" : "Add card"}
            </Button>
          </div>
        )}
      </Card>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-brand-navy">Payments</h2>
        {history.isError && <ErrorBanner message={apiErrorText(history.error)} />}
        {history.isLoading ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <EmptyState>No payments yet.</EmptyState>
        ) : (
          rows.map((p) => (
            <Card key={p.id} className="!p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link to={`/org/bookings/${p.bookingId}`} className="font-semibold text-brand-navy hover:underline">
                    {p.shiftTitle}
                  </Link>
                  <p className="text-sm text-slate-600">
                    {[p.workerName, p.locationName, formatDate(p.shiftDate)].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-brand-navy">{formatCents(p.amountCents)}</span>
                  <Badge status={p.disputed ? "DISPUTED" : p.status} label={p.disputed ? "Disputed" : STATUS[p.status]} />
                </div>
              </div>
              {p.status === "FAILED" && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-red-700">
                    {p.failureReason}
                    {p.nextAttemptAt && ` Next automatic try: ${formatDateTime(p.nextAttemptAt)}`}
                  </p>
                  <Button onClick={() => retry.mutate(p.id)} loading={retry.isPending && retry.variables === p.id} disabled={!card}>
                    Retry now
                  </Button>
                </div>
              )}
              {p.refundedCents > 0 && (
                <p className="mt-2 text-sm text-slate-600">{formatCents(p.refundedCents)} was refunded.</p>
              )}
              <details className="mt-2">
                <summary className="cursor-pointer text-sm font-medium text-brand-blue">Breakdown</summary>
                <div className="mt-2">
                  <Breakdown amounts={{ ...p, totalCents: p.amountCents }} />
                </div>
              </details>
            </Card>
          ))
        )}
        <Pager page={page} pageSize={PAGE_SIZE} total={history.data?.total ?? 0} onPage={setPage} />
      </section>
    </div>
  );
}
