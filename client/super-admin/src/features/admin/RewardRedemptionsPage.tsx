import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { Card } from "@shared/components/Card";
import { Badge } from "@shared/components/Badge";
import { FormField } from "@shared/components/FormField";
import { Input, Select, Textarea } from "@shared/components/Input";
import { Modal } from "@shared/components/Modal";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";

/**
 * Shift Rewards redemption queue (ADR-015). Pull-only: a row exists only when a
 * worker or pharmacy owner asked. The admin orders the Tango Card by hand in the
 * Tango portal, then marks the request SENT here (date + optional reference) —
 * that posts the REDEEM line and notifies the requester. Or CANCEL with a reason.
 */

type Status = "REQUESTED" | "SENT" | "CANCELLED";

interface Person {
  id: string;
  fullName: string | null;
  email: string;
}

interface AdminRedemption {
  id: string;
  amountCents: number;
  provider: string;
  status: Status;
  requestedAt: string;
  sentAt: string | null;
  processedAt: string | null;
  externalRef: string | null;
  adminNote: string | null;
  cancelReason: string | null;
  account: { id: string; holderType: "WORKER" | "ORGANIZATION"; holderName: string; balanceCents: number };
  requestedBy: Person;
  processedBy: Person | null;
}

interface Page {
  redemptions: AdminRedemption[];
  total: number;
}

const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
const cents = (c: number) => money.format(c / 100);
const when = (iso: string) => new Date(iso).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" });
const today = () => new Date().toISOString().slice(0, 10);

function errText(err: unknown, fallback: string) {
  return err instanceof ApiError ? (err.details[0]?.message ?? err.message) : fallback;
}

export function RewardRedemptionsPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [status, setStatus] = useState<Status>("REQUESTED");
  const [sending, setSending] = useState<AdminRedemption | null>(null);
  const [cancelling, setCancelling] = useState<AdminRedemption | null>(null);
  const [sentDate, setSentDate] = useState(today());
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [formError, setFormError] = useState("");

  const query = useQuery({
    queryKey: ["admin-redemptions", status],
    queryFn: () => api<Page>(`/admin/rewards/redemptions?status=${status}&pageSize=100`),
  });

  const process = useMutation({
    mutationFn: (vars: { id: string; body: Record<string, unknown> }) =>
      api(`/admin/rewards/redemptions/${vars.id}`, { method: "PATCH", body: vars.body }),
    onSuccess: (_d, vars) => {
      notify(vars.body.action === "MARK_SENT" ? "Marked as sent. The requester was notified." : "Request cancelled.", "success");
      setSending(null);
      setCancelling(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-redemptions"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-reward-accounts"] });
    },
    onError: (err) => setFormError(errText(err, "Update failed")),
  });

  function openSend(r: AdminRedemption) {
    setSending(r);
    setSentDate(today());
    setRef("");
    setNote("");
    setFormError("");
  }

  function openCancel(r: AdminRedemption) {
    setCancelling(r);
    setReason("");
    setFormError("");
  }

  function submitSend() {
    if (!sending) return;
    if (!sentDate) return setFormError("Enter the date the card was sent");
    process.mutate({
      id: sending.id,
      body: {
        action: "MARK_SENT",
        // Noon UTC keeps the chosen calendar date in every Canadian time zone.
        sentAt: `${sentDate}T12:00:00.000Z`,
        externalRef: ref.trim() || undefined,
        adminNote: note.trim() || undefined,
      },
    });
  }

  function submitCancel() {
    if (!cancelling) return;
    if (!reason.trim()) return setFormError("A reason is required to cancel");
    process.mutate({ id: cancelling.id, body: { action: "CANCEL", reason: reason.trim() } });
  }

  const rows = query.data?.redemptions ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-brand-navy">Reward redemptions</h1>
          <p className="text-sm text-slate-600">
            Order each card in the Tango portal, then mark it sent here. Oldest requests first.
          </p>
        </div>
        <div className="w-44">
          <Select value={status} onChange={(e) => setStatus(e.target.value as Status)} aria-label="Status filter">
            <option value="REQUESTED">Waiting</option>
            <option value="SENT">Sent</option>
            <option value="CANCELLED">Cancelled</option>
          </Select>
        </div>
      </div>

      {query.isError && (
        <p role="alert" className="text-sm font-medium text-red-600">
          {errText(query.error, "Could not load the queue")}
        </p>
      )}

      {query.isLoading ? (
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <p className="py-8 text-center text-sm text-slate-500">
            {status === "REQUESTED" ? "No one is waiting for a gift card." : `No ${status.toLowerCase()} redemptions.`}
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <Card key={r.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-lg font-semibold text-brand-navy">{cents(r.amountCents)}</p>
                  <p className="text-sm text-slate-700">
                    {r.account.holderName}{" "}
                    <span className="text-xs text-slate-500">
                      ({r.account.holderType === "WORKER" ? "worker" : "pharmacy"})
                    </span>
                  </p>
                  <p className="text-sm text-slate-600">
                    Requested by {r.requestedBy.fullName ?? r.requestedBy.email} · {r.requestedBy.email}
                  </p>
                  <p className="text-xs text-slate-500">Requested {when(r.requestedAt)}</p>
                  <p className="text-xs text-slate-500">Current balance {cents(r.account.balanceCents)}</p>
                  {r.status === "SENT" && (
                    <p className="mt-1 text-xs text-slate-600">
                      Sent {r.sentAt ? new Date(r.sentAt).toLocaleDateString("en-CA") : ""}
                      {r.externalRef && ` · ref ${r.externalRef}`}
                      {r.processedBy && ` · by ${r.processedBy.fullName ?? r.processedBy.email}`}
                      {r.adminNote && <span className="block">Note: {r.adminNote}</span>}
                    </p>
                  )}
                  {r.status === "CANCELLED" && r.cancelReason && (
                    <p className="mt-1 text-xs text-red-600">Reason: {r.cancelReason}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge status={r.status} label={r.status === "REQUESTED" ? "WAITING" : undefined} />
                  {r.status === "REQUESTED" && (
                    <>
                      <Button variant="secondary" onClick={() => openCancel(r)}>
                        Cancel
                      </Button>
                      <Button onClick={() => openSend(r)}>Mark sent</Button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {sending && (
        <Modal
          title={`Mark ${cents(sending.amountCents)} as sent`}
          onClose={() => setSending(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setSending(null)}>
                Back
              </Button>
              <Button onClick={submitSend} loading={process.isPending}>
                Mark sent
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              For {sending.account.holderName} ({sending.requestedBy.email}). This posts a {cents(sending.amountCents)}{" "}
              redemption to their balance and notifies them.
            </p>
            <FormField label="Date sent" htmlFor="sentAt">
              <Input
                id="sentAt"
                type="date"
                max={today()}
                value={sentDate}
                onChange={(e) => setSentDate(e.target.value)}
              />
            </FormField>
            <FormField label="Tango reference (optional)" htmlFor="ref">
              <Input id="ref" value={ref} maxLength={200} onChange={(e) => setRef(e.target.value)} />
            </FormField>
            <FormField label="Note (optional)" htmlFor="note">
              <Textarea id="note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
            </FormField>
            {formError && (
              <p role="alert" className="text-sm font-medium text-red-600">
                {formError}
              </p>
            )}
          </div>
        </Modal>
      )}

      {cancelling && (
        <Modal
          title={`Cancel ${cents(cancelling.amountCents)} request`}
          onClose={() => setCancelling(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setCancelling(null)}>
                Back
              </Button>
              <Button variant="danger" onClick={submitCancel} loading={process.isPending}>
                Cancel request
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              The hold is released and {cancelling.account.holderName} is notified with your reason.
            </p>
            <FormField label="Reason" htmlFor="reason">
              <Textarea id="reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </FormField>
            {formError && (
              <p role="alert" className="text-sm font-medium text-red-600">
                {formError}
              </p>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
