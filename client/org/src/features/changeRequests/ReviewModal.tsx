import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Badge } from "@shared/components/Badge";
import { Button } from "@shared/components/Button";
import { FormField } from "@shared/components/FormField";
import { Textarea } from "@shared/components/Input";
import { Modal } from "@shared/components/Modal";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";
import { WORKER_ROLE_LABELS } from "@shared/lib/types";
import {
  formatDateTime,
  requestStatusLabel,
  type ChangeRequest,
  type ChangeRequestDetail,
} from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { TermsDiff } from "./TermsDiff";
import { ProposeChangesModal } from "./ProposeChangesModal";

/**
 * Org-side review of an applicant's change request (ADR-017): original vs
 * requested side by side, then Accept (assigns them on these terms) / Counter /
 * Decline (application stays pending at the posted terms).
 */
export function ReviewModal({
  request,
  onClose,
  onDone,
}: {
  request: ChangeRequest;
  onClose: () => void;
  onDone: () => void;
}) {
  const { notify } = useToast();
  const [mode, setMode] = useState<"review" | "counter" | "decline">("review");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"ACCEPT" | "DECLINE" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const detail = useQuery({
    queryKey: ["change-request", request.id],
    queryFn: () => api<ChangeRequestDetail>(`/change-requests/${request.id}`),
  });
  const current = detail.data?.request ?? request;
  const history = (detail.data?.chain ?? []).filter((r) => r.id !== current.id);
  const countersLeft = detail.data?.countersLeft ?? 0;
  const isOpenForOrg = current.status === "OPEN" && current.proposedBy === "WORKER";

  async function respond(action: "ACCEPT" | "DECLINE") {
    setBusy(action);
    setError(null);
    try {
      await api(`/change-requests/${current.id}`, {
        method: "PATCH",
        body: { action, note: note.trim() || undefined },
      });
      notify(
        action === "ACCEPT" ? "Accepted. The applicant is booked on these terms." : "Declined. Their application stays at the posted terms.",
        "success",
      );
      onDone();
    } catch (err) {
      setError(apiErrorText(err));
      setBusy(null);
    }
  }

  if (mode === "counter") {
    return (
      <ProposeChangesModal
        title="Counter offer"
        intro={
          <>
            Start from {current.worker.fullName ?? "the applicant"}&apos;s request and adjust. They can accept
            (and be booked){countersLeft > 1 ? ", counter" : ""} or decline.
          </>
        }
        baseline={current.baseline}
        initial={current.proposedTerms}
        mustDifferFrom={current.proposedTerms}
        referenceLabel="Posted"
        submitLabel="Send counter offer"
        onClose={() => setMode("review")}
        onSubmit={async (changes, n) => {
          await api(`/change-requests/${current.id}/counter`, { method: "POST", body: { changes, note: n } });
          notify("Counter offer sent", "success");
          onDone();
        }}
      />
    );
  }

  return (
    <Modal
      title="Review requested changes"
      onClose={onClose}
      size="lg"
      footer={
        isOpenForOrg ? (
          mode === "decline" ? (
            <>
              <Button variant="secondary" onClick={() => setMode("review")}>
                Back
              </Button>
              <Button variant="danger" onClick={() => respond("DECLINE")} loading={busy === "DECLINE"}>
                Decline request
              </Button>
            </>
          ) : (
            <>
              <Button variant="danger" onClick={() => setMode("decline")} disabled={busy !== null}>
                Decline
              </Button>
              {countersLeft > 0 && (
                <Button variant="secondary" onClick={() => setMode("counter")} disabled={busy !== null}>
                  Counter ({countersLeft} left)
                </Button>
              )}
              <Button variant="success" onClick={() => respond("ACCEPT")} loading={busy === "ACCEPT"}>
                Accept &amp; assign
              </Button>
            </>
          )
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-brand-navy">{current.worker.fullName ?? "Applicant"}</p>
          <p className="text-xs text-slate-500">
            {WORKER_ROLE_LABELS[current.worker.workerRole]} · requested {formatDateTime(current.createdAt)}
          </p>
        </div>
        <Badge status={current.status} label={requestStatusLabel(current, "ORGANIZATION")} />
      </div>

      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      <TermsDiff
        original={current.baseline}
        proposed={current.proposedTerms}
        proposedLabel={current.proposedBy === "WORKER" ? "Requested" : "Your counter"}
      />

      {current.note && (
        <p className="mt-3 rounded-lg bg-surface-muted px-3 py-2 text-sm text-slate-700">
          <span className="font-medium">Note:</span> {current.note}
        </p>
      )}

      {isOpenForOrg && detail.data && countersLeft === 0 && (
        <p className="mt-3 text-sm text-slate-600">All counter offers have been used. Accept or decline this one.</p>
      )}

      {mode === "decline" && (
        <div className="mt-4">
          <FormField label="Reason (optional, shown to the applicant)" htmlFor="decline-note">
            <Textarea id="decline-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </FormField>
        </div>
      )}

      {detail.isLoading ? (
        <div className="mt-4 flex justify-center">
          <Spinner className="h-5 w-5" />
        </div>
      ) : (
        history.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Negotiation so far</p>
            <ol className="space-y-1 text-sm">
              {history.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2">
                  <Badge status={r.status} />
                  <span className="text-slate-600">
                    {r.proposedBy === "WORKER" ? "Applicant" : "Pharmacy"} proposed {r.changedFields.length} change
                    {r.changedFields.length === 1 ? "" : "s"} · {formatDateTime(r.createdAt)}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )
      )}
    </Modal>
  );
}
