import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@shared/lib/api";
import { Badge } from "@shared/components/Badge";
import { Button } from "@shared/components/Button";
import { Card, CardTitle } from "@shared/components/Card";
import { FormField } from "@shared/components/FormField";
import { Select, Textarea } from "@shared/components/Input";
import { Modal } from "@shared/components/Modal";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";

type PaymentStatus = "PENDING" | "SUCCEEDED" | "FAILED" | "REFUNDED";
type Filter = "ALL" | "FAILED" | "DISPUTED" | "REFUNDED";

interface AdminPayment {
  id: string;
  status: PaymentStatus;
  amountCents: number;
  payCents: number;
  reimbursementCents: number;
  boostCents: number;
  platformFeeCents: number;
  refundedCents: number;
  disputed: boolean;
  failureReason: string | null;
  createdAt: string;
  workerName: string | null;
  pharmacyName: string;
  shiftTitle: string;
  shiftDate: string;
  payout: { status: PaymentStatus; amountCents: number; failureReason: string | null } | null;
  canRefund: boolean;
}

interface PaymentsResponse {
  enabled: boolean;
  payments: AdminPayment[];
  problems: Array<{ id: string; type: string; error: string; receivedAt: string }>;
  total: number;
}

interface QueriedHours {
  id: string;
  shiftTitle: string;
  pharmacyName: string;
  workerName: string;
  agreedStartAt: string;
  agreedEndAt: string;
  checkedInAt: string | null;
  completedAt: string | null;
  note: string | null;
}

const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
const cents = (c: number) => money.format(c / 100);
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" }) : "not recorded";
const errText = (err: unknown) =>
  err instanceof ApiError ? (err.details[0]?.message ?? err.message) : "Something went wrong. Please try again.";
const PAGE_SIZE = 25;

/** /admin/payments: every charge with its payout, refunds, and hours a pharmacy questioned. */
export function PaymentsPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [page, setPage] = useState(1);
  const [refunding, setRefunding] = useState<AdminPayment | null>(null);
  const [deciding, setDeciding] = useState<{ row: QueriedHours; decision: "CHARGE" | "WAIVE" } | null>(null);
  const [reason, setReason] = useState("");
  const [formError, setFormError] = useState("");

  const query = useQuery({
    queryKey: ["admin-payments", filter, page],
    queryFn: () => api<PaymentsResponse>(`/admin/payments?filter=${filter}&page=${page}&pageSize=${PAGE_SIZE}`),
  });
  const hours = useQuery({
    queryKey: ["admin-hours"],
    queryFn: () => api<{ bookings: QueriedHours[] }>("/admin/payments/hours"),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-payments"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-hours"] });
  };

  const refund = useMutation({
    mutationFn: (v: { id: string; reason: string }) =>
      api(`/admin/payments/${v.id}/refund`, { method: "POST", body: { reason: v.reason } }),
    onSuccess: () => {
      notify("Refund sent to Stripe. The status updates when Stripe confirms it.", "success");
      setRefunding(null);
      refresh();
    },
    onError: (err) => setFormError(errText(err)),
  });
  const decide = useMutation({
    mutationFn: (v: { id: string; decision: "CHARGE" | "WAIVE" }) =>
      api(`/admin/payments/hours/${v.id}`, { method: "PATCH", body: { decision: v.decision } }),
    onSuccess: () => {
      notify("Decision saved. Both sides were notified.", "success");
      setDeciding(null);
      refresh();
    },
    onError: (err) => setFormError(errText(err)),
  });

  const rows = query.data?.payments ?? [];
  const problems = query.data?.problems ?? [];
  const queried = hours.data?.bookings ?? [];
  const pages = Math.max(1, Math.ceil((query.data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-brand-navy">Payments</h1>
          <p className="text-sm text-slate-600">What pharmacies were charged and what workers were paid.</p>
        </div>
        <div className="w-44">
          <Select
            value={filter}
            aria-label="Payment filter"
            onChange={(e) => {
              setFilter(e.target.value as Filter);
              setPage(1);
            }}
          >
            <option value="ALL">All payments</option>
            <option value="FAILED">Failed</option>
            <option value="DISPUTED">Disputed</option>
            <option value="REFUNDED">Refunded</option>
          </Select>
        </div>
      </div>

      {query.data && !query.data.enabled && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Payments are off because the Stripe keys aren&apos;t set on this server.
        </p>
      )}
      {(query.isError || hours.isError) && (
        <p role="alert" className="text-sm font-medium text-red-600">
          {errText(query.error ?? hours.error)}
        </p>
      )}

      {problems.length > 0 && (
        <Card className="border-red-200">
          <CardTitle>Stripe events that need attention</CardTitle>
          <ul className="mt-2 space-y-2 text-sm text-slate-700">
            {problems.map((p) => (
              <li key={p.id} className="break-words">
                <span className="font-semibold">{p.type}</span>, {when(p.receivedAt)}: {p.error}
                <span className="block text-xs text-slate-500">{p.id}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {queried.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-brand-navy">Questioned hours</h2>
          {queried.map((b) => (
            <Card key={b.id} className="!p-4">
              <p className="font-semibold text-brand-navy">{b.shiftTitle}</p>
              <p className="text-sm text-slate-600">
                {b.pharmacyName} · {b.workerName}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Agreed {when(b.agreedStartAt)} to {when(b.agreedEndAt)}
              </p>
              <p className="text-sm text-slate-600">
                Checked in {when(b.checkedInAt)}, completed {when(b.completedAt)}
              </p>
              {b.note && <p className="mt-2 text-sm text-slate-800">Pharmacy: {b.note}</p>}
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setFormError("");
                    setDeciding({ row: b, decision: "WAIVE" });
                  }}
                >
                  Don&apos;t charge
                </Button>
                <Button
                  onClick={() => {
                    setFormError("");
                    setDeciding({ row: b, decision: "CHARGE" });
                  }}
                >
                  Charge agreed hours
                </Button>
              </div>
            </Card>
          ))}
        </section>
      )}

      {query.isLoading ? (
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <p className="py-8 text-center text-sm text-slate-500">No payments to show.</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {rows.map((p) => (
            <Card key={p.id} className="!p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-brand-navy">
                    {cents(p.amountCents)} · {p.pharmacyName}
                  </p>
                  <p className="text-sm text-slate-600">
                    {p.shiftTitle}, {new Date(p.shiftDate).toLocaleDateString("en-CA")} · {p.workerName ?? "Worker"}
                  </p>
                  <p className="text-xs text-slate-500">
                    Pay {cents(p.payCents)} · reimbursements {cents(p.reimbursementCents)} · boost {cents(p.boostCents)} · fee{" "}
                    {cents(p.platformFeeCents)}
                  </p>
                  {p.status === "FAILED" && <p className="mt-1 text-sm text-red-700">{p.failureReason}</p>}
                  {p.refundedCents > 0 && (
                    <p className="mt-1 text-sm text-slate-700">
                      {cents(p.refundedCents)} refunded
                      {p.refundedCents < p.amountCents && ". Partial refunds don't change the worker's pay or rewards."}
                    </p>
                  )}
                  {p.payout && (
                    <p className="mt-1 text-sm text-slate-600">
                      Worker payout {cents(p.payout.amountCents)}: {p.payout.status.toLowerCase()}
                      {p.payout.failureReason && ` (${p.payout.failureReason})`}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Badge status={p.disputed ? "DISPUTED" : p.status} />
                  {p.canRefund && (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setReason("");
                        setFormError("");
                        setRefunding(p);
                      }}
                    >
                      Refund
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
          {pages > 1 && (
            <div className="flex items-center justify-between">
              <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <span className="text-sm text-slate-600">
                Page {page} of {pages}
              </span>
              <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </div>
          )}
        </div>
      )}

      {refunding && (
        <Modal
          title={`Refund ${cents(refunding.amountCents - refunding.refundedCents)}`}
          onClose={() => setRefunding(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setRefunding(null)}>
                Back
              </Button>
              <Button
                variant="danger"
                loading={refund.isPending}
                onClick={() =>
                  reason.trim().length < 3
                    ? setFormError("Enter a reason")
                    : refund.mutate({ id: refunding.id, reason: reason.trim() })
                }
              >
                Refund in full
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              {refunding.pharmacyName} gets the money back. The worker&apos;s pay and both sides&apos; rewards for this shift are
              reversed. This can&apos;t be undone.
            </p>
            <FormField label="Reason" htmlFor="refund-reason">
              <Textarea id="refund-reason" rows={3} maxLength={400} value={reason} onChange={(e) => setReason(e.target.value)} />
            </FormField>
            {formError && (
              <p role="alert" className="text-sm font-medium text-red-600">
                {formError}
              </p>
            )}
          </div>
        </Modal>
      )}

      {deciding && (
        <Modal
          title={deciding.decision === "CHARGE" ? "Charge the agreed hours?" : "Don't charge for this shift?"}
          onClose={() => setDeciding(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDeciding(null)}>
                Back
              </Button>
              <Button
                variant={deciding.decision === "CHARGE" ? "primary" : "danger"}
                loading={decide.isPending}
                onClick={() => decide.mutate({ id: deciding.row.id, decision: deciding.decision })}
              >
                {deciding.decision === "CHARGE" ? "Charge the pharmacy" : "Don't charge"}
              </Button>
            </>
          }
        >
          <p className="text-sm text-slate-700">
            {deciding.decision === "CHARGE"
              ? `${deciding.row.pharmacyName}'s card is charged the full agreed amount and ${deciding.row.workerName} is paid.`
              : `${deciding.row.workerName} is not paid through ShiftStarter for this shift, and no rewards are earned. This can't be undone.`}
          </p>
          {formError && (
            <p role="alert" className="mt-3 text-sm font-medium text-red-600">
              {formError}
            </p>
          )}
        </Modal>
      )}
    </div>
  );
}
