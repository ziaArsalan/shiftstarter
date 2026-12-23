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
  status: "NOT_STARTED" | "INCOMPLETE" | "READY";
  waitingCents: number;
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

/** /worker/payouts: payout setup on Stripe's page, and pay history. */
export function PayoutsPage() {
  const { notify } = useToast();
  const [params] = useSearchParams();
  const [page, setPage] = useState(1);
  const status = useQuery({ queryKey: ["payouts"], queryFn: () => api<Payouts>("/workers/me/payouts") });
  const history = useQuery({
    queryKey: ["worker-payments", page],
    queryFn: () => api<{ payments: Payout[]; total: number }>(`/workers/me/payments?page=${page}&pageSize=${PAGE_SIZE}`),
  });
  const setup = useMutation({
    mutationFn: () => api<{ url: string }>("/workers/me/payouts/setup", { method: "POST" }),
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
      {params.get("setup") === "expired" && s.status !== "READY" && (
        <ErrorBanner message="That setup link expired. Continue setup to get a new one." />
      )}
      <Card>
        <CardTitle>Bank details</CardTitle>
        {!s.enabled ? (
          <p className="text-sm text-slate-600">Payouts aren&apos;t switched on yet. We&apos;ll let you know when you can set them up.</p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 flex-1 text-sm text-slate-700">
              {s.status === "READY"
                ? "Payouts are set up."
                : s.status === "INCOMPLETE"
                  ? "Setup isn't finished, or Stripe is still checking your details."
                  : "Add your bank details on Stripe's secure page to get paid. ShiftStarter never sees them."}
              {s.waitingCents > 0 && (
                <span className="mt-1 block font-semibold text-brand-navy">{formatCents(s.waitingCents)} is waiting to be sent.</span>
              )}
            </p>
            {s.status !== "READY" && (
              <Button onClick={() => setup.mutate()} loading={setup.isPending}>
                {s.status === "INCOMPLETE" ? "Continue setup" : "Set up payouts"}
              </Button>
            )}
          </div>
        )}
      </Card>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-brand-navy">Pay history</h2>
        {history.isError && <ErrorBanner message={apiErrorText(history.error)} />}
        {history.isLoading ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <EmptyState>No pay yet. Completed shifts appear here once the pharmacy has paid.</EmptyState>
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
