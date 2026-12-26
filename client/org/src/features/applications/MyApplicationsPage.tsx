import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Badge } from "@shared/components/Badge";
import { Button } from "@shared/components/Button";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";
import { WORKER_ROLE_LABELS } from "@shared/lib/types";
import {
  formatDateTime,
  formatRate,
  formatShiftWindow,
  requestStatusLabel,
  shiftTerms,
  type ApplicationStatus,
  type WorkerApplication,
} from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { ChainLogo, EmptyState, ErrorBanner, PageHeader, RewardPill } from "../shifts/ShiftBits";
import { TermsDiff } from "../changeRequests/TermsDiff";
import { ProposeChangesModal } from "../changeRequests/ProposeChangesModal";

const STATUS_HINT: Partial<Record<ApplicationStatus, string>> = {
  REJECTED: "The pharmacy chose not to go ahead.",
  VOIDED: "Closed because the shift was filled by someone else or cancelled.",
  WITHDRAWN: "You withdrew this application.",
};

/** /worker/applications — status, request state, accept/decline counters, withdraw. */
export function MyApplicationsPage() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["my-applications"],
    queryFn: () => api<{ applications: WorkerApplication[]; total: number }>("/workers/me/applications?pageSize=100"),
  });
  const apps = query.data?.applications ?? [];
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["my-applications"] });
    void queryClient.invalidateQueries({ queryKey: ["bookings"] });
  };

  return (
    <div className="space-y-6">
      <PageHeader title="My applications" subtitle="Where each application and requested change stands." />
      {query.isError && <ErrorBanner message={apiErrorText(query.error)} />}
      {query.isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : apps.length === 0 ? (
        <EmptyState>
          You haven&apos;t applied to any shifts yet.{" "}
          <Link to="/worker/shifts" className="font-semibold text-brand-blue hover:underline">
            Find a shift
          </Link>
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {apps.map((a) => (
            <ApplicationCard key={a.id} a={a} onChanged={refresh} />
          ))}
        </div>
      )}
    </div>
  );
}

function ApplicationCard({ a, onChanged }: { a: WorkerApplication; onChanged: () => void }) {
  const { notify } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [countering, setCountering] = useState(false);
  const r = a.latestChangeRequest;
  const open = r && r.status === "OPEN" ? r : null;
  const counterForMe = open && open.proposedBy === "ORGANIZATION";
  const mineOpen = open && open.proposedBy === "WORKER";
  const pending = a.status === "PENDING";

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

  const respond = (action: "ACCEPT" | "DECLINE" | "WITHDRAW", success: string) =>
    open && run(action, () => api(`/change-requests/${open.id}`, { method: "PATCH", body: { action } }), success);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Link to={`/worker/shifts/${a.shift.id}`} className="flex min-w-0 items-start gap-3">
          <ChainLogo chain={a.shift.chain} fallbackName={a.shift.organization.name} />
          <div className="min-w-0">
            <p className="truncate font-semibold text-brand-navy">
              {WORKER_ROLE_LABELS[a.shift.roleRequired]} · {a.shift.chain?.name ?? a.shift.organization.name}
            </p>
            <p className="text-sm text-slate-600">
              {formatShiftWindow(a.shift.startAt, a.shift.endAt)} · {formatRate(a.shift.hourlyRate)} ·{" "}
              {a.shift.location.city}
            </p>
            <div className="mt-1">
              <RewardPill totalCents={a.shift.totalRewardCents} boostCents={a.shift.rewardBoostCents} />
            </div>
          </div>
        </Link>
        <div className="text-right">
          <Badge status={a.status} />
          <p className="mt-1 text-xs text-slate-400">Applied {formatDateTime(a.appliedAt)}</p>
        </div>
      </div>

      {STATUS_HINT[a.status] && <p className="mt-2 text-sm text-slate-500">{STATUS_HINT[a.status]}</p>}

      {r && (
        <div className={`mt-4 rounded-lg border p-3 ${counterForMe ? "border-blue-200 bg-blue-50" : "border-slate-200"}`}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-brand-navy">
              {r.proposedBy === "ORGANIZATION" ? "Counter offer from the pharmacy" : "Your requested changes"}
            </p>
            <Badge status={r.status} label={requestStatusLabel(r, "WORKER")} />
          </div>
          <TermsDiff
            original={r.baseline}
            proposed={r.proposedTerms}
            originalLabel="Posted"
            proposedLabel={r.proposedBy === "ORGANIZATION" ? "Their offer" : "You asked for"}
            changedOnly
          />
          {r.note && <p className="mt-2 text-sm text-slate-700">Note: {r.note}</p>}
          {r.responseNote && !["SHIFT_FILLED", "SHIFT_CANCELLED", "TERMS_CHANGED"].includes(r.responseNote) && (
            <p className="mt-1 text-sm text-slate-700">Response: {r.responseNote}</p>
          )}
          {r.status === "DECLINED" && r.proposedBy === "WORKER" && pending && (
            <p className="mt-2 text-xs text-slate-500">Your application is still active at the posted terms.</p>
          )}
          {counterForMe && (
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <Button
                variant="secondary"
                disabled={busy !== null}
                loading={busy === "DECLINE"}
                onClick={() => respond("DECLINE", "Counter declined. You're still in the running at the posted terms.")}
              >
                Decline
              </Button>
              {a.countersLeft > 0 && (
                <Button variant="secondary" disabled={busy !== null} onClick={() => setCountering(true)}>
                  Counter ({a.countersLeft} left)
                </Button>
              )}
              <Button
                variant="success"
                disabled={busy !== null}
                loading={busy === "ACCEPT"}
                onClick={() => respond("ACCEPT", "Accepted. You're booked on these terms.")}
              >
                Accept &amp; get booked
              </Button>
            </div>
          )}
          {counterForMe && a.countersLeft === 0 && (
            <p className="mt-2 text-xs text-slate-500">All counter offers have been used. Accept or decline this one.</p>
          )}
          {mineOpen && (
            <div className="mt-3 flex justify-end">
              <Button
                variant="ghost"
                disabled={busy !== null}
                loading={busy === "WITHDRAW"}
                onClick={() => respond("WITHDRAW", "Request withdrawn. Your application stays at the posted terms.")}
              >
                Withdraw request
              </Button>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="mt-3">
          <ErrorBanner message={error} />
        </div>
      )}

      <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
        {a.booking && (
          <Link
            to={`/worker/bookings/${a.booking.id}`}
            className="inline-flex items-center rounded-lg bg-brand-blue px-4 py-2 text-sm font-semibold text-white hover:bg-brand-navy"
          >
            View booking
          </Link>
        )}
        {pending && !open && a.shift.assignable && a.countersLeft > 0 && (
          <Button variant="secondary" onClick={() => setRequesting(true)}>
            Request changes
          </Button>
        )}
        {pending && (
          <Button
            variant="ghost"
            disabled={busy !== null}
            loading={busy === "withdraw-app"}
            onClick={() => {
              if (!window.confirm("Withdraw your application? Any open change request is closed too.")) return;
              void run(
                "withdraw-app",
                () => api(`/applications/${a.id}`, { method: "PATCH", body: { action: "WITHDRAW" } }),
                "Application withdrawn",
              );
            }}
          >
            Withdraw application
          </Button>
        )}
      </div>

      {countering && open && (
        <ProposeChangesModal
          title="Counter offer"
          intro="Start from the pharmacy's offer and adjust. They can accept (you're booked on these terms) or decline."
          baseline={open.baseline}
          initial={open.proposedTerms}
          mustDifferFrom={open.proposedTerms}
          referenceLabel="Posted"
          submitLabel="Send counter offer"
          onClose={() => setCountering(false)}
          onSubmit={async (changes, note) => {
            await api(`/change-requests/${open.id}/counter`, { method: "POST", body: { changes, note } });
            notify("Counter offer sent", "success");
            setCountering(false);
            onChanged();
          }}
        />
      )}

      {requesting && (
        <ProposeChangesModal
          title="Request changes"
          intro="The pharmacy can accept (you're booked on these terms), counter, or decline."
          baseline={shiftTerms(a.shift)}
          submitLabel="Send request"
          onClose={() => setRequesting(false)}
          onSubmit={async (changes, note) => {
            await api(`/applications/${a.id}/change-requests`, { method: "POST", body: { changes, note } });
            notify("Change request sent", "success");
            setRequesting(false);
            onChanged();
          }}
        />
      )}
    </div>
  );
}
