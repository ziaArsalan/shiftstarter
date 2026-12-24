import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Badge } from "@shared/components/Badge";
import { Button } from "@shared/components/Button";
import { Card, CardTitle } from "@shared/components/Card";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";
import { WORKER_ROLE_LABELS } from "@shared/lib/types";
import {
  formatCents,
  formatDateTime,
  requestStatusLabel,
  type ChangeRequest,
  type OrgApplication,
  type Shift,
} from "../../lib/marketplace";
import { RatingText } from "../reviews/Reviews";
import { apiErrorText } from "../../lib/errors";
import { ReviewModal } from "../changeRequests/ReviewModal";
import { ChainLogo, EmptyState, ErrorBanner, TermsSummary } from "./ShiftBits";
import { ShiftTimeline } from "./ShiftTimeline";
import { shiftDisplayStatus } from "./OrgShiftsPage";

/** /org/shifts/:id — shift summary, applicants (Assign / Review), timeline. */
export function OrgShiftDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [reviewing, setReviewing] = useState<ChangeRequest | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const shiftQuery = useQuery({
    queryKey: ["org-shift", id],
    queryFn: () => api<{ shift: Shift }>(`/orgs/me/shifts/${id}`),
  });
  const appsQuery = useQuery({
    queryKey: ["org-shift-applications", id],
    queryFn: () =>
      api<{ shiftAssignable: boolean; applications: OrgApplication[]; total: number }>(
        `/orgs/me/shifts/${id}/applications?pageSize=100`,
      ),
  });
  const matching = useQuery({
    queryKey: ["org-shift-matching", id],
    queryFn: () => api<{ count: number }>(`/orgs/me/shifts/${id}/matching-workers?limit=0`),
    enabled: shiftQuery.data?.shift.status === "OPEN",
  });

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ["org-shift", id] });
    void queryClient.invalidateQueries({ queryKey: ["org-shift-applications", id] });
    void queryClient.invalidateQueries({ queryKey: ["shift-events", id] });
    void queryClient.invalidateQueries({ queryKey: ["org-shifts"] });
    void queryClient.invalidateQueries({ queryKey: ["bookings"] });
  }

  async function run(key: string, fn: () => Promise<unknown>, success: string) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      notify(success, "success");
      refresh();
    } catch (err) {
      setError(apiErrorText(err));
      refresh(); // the shift may have changed under us (e.g. filled by someone else)
    } finally {
      setBusy(null);
    }
  }

  if (shiftQuery.isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner />
      </div>
    );
  }
  const shift = shiftQuery.data?.shift;
  if (!shift) return <ErrorBanner message={apiErrorText(shiftQuery.error)} />;

  const display = shiftDisplayStatus(shift);
  const editable = shift.status === "DRAFT" || shift.status === "OPEN";
  const applications = appsQuery.data?.applications ?? [];
  // Cosmetic: the server already nulls `action` when the shift isn't assignable.
  const assignable = shift.assignable && (appsQuery.data?.shiftAssignable ?? false);
  const bookingId = applications.find((a) => a.booking)?.booking?.id ?? null;

  return (
    <div className="space-y-6">
      <Link to="/org/shifts" className="text-sm font-semibold text-brand-blue hover:underline">
        ← All shifts
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <ChainLogo chain={shift.chain} fallbackName={shift.organization.name} size="lg" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-brand-navy">{shift.title}</h1>
              <Badge status={display.status} label={display.label} />
            </div>
            <p className="text-slate-600">
              {shift.chain?.name ?? shift.organization.name} · {WORKER_ROLE_LABELS[shift.roleRequired]} ·{" "}
              {shift.location.name}, {shift.location.city}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {shift.status === "DRAFT" && (
            <Button
              loading={busy === "publish"}
              onClick={() => run("publish", () => api(`/orgs/me/shifts/${id}/publish`, { method: "POST" }), "Shift published")}
            >
              Publish
            </Button>
          )}
          {editable && (
            <Button variant="secondary" onClick={() => navigate(`/org/shifts/${id}/edit`)}>
              Edit
            </Button>
          )}
          {editable && (
            <Button
              variant="danger"
              loading={busy === "cancel"}
              onClick={() => {
                const reason = window.prompt(
                  "Cancel this shift? Applicants and open requests are closed and notified.\n\nReason (optional):",
                );
                if (reason === null) return;
                void run(
                  "cancel",
                  () => api(`/orgs/me/shifts/${id}/cancel`, { method: "POST", body: { reason: reason || undefined } }),
                  "Shift cancelled",
                );
              }}
            >
              Cancel shift
            </Button>
          )}
          {shift.status === "DRAFT" && (
            <Button
              variant="ghost"
              loading={busy === "delete"}
              onClick={async () => {
                if (!window.confirm("Delete this draft? This cannot be undone.")) return;
                try {
                  await api(`/orgs/me/shifts/${id}`, { method: "DELETE" });
                  void queryClient.invalidateQueries({ queryKey: ["org-shifts"] });
                  notify("Draft deleted", "info");
                  navigate("/org/shifts");
                } catch (err) {
                  setError(apiErrorText(err));
                }
              }}
            >
              Delete draft
            </Button>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardTitle>Posted terms</CardTitle>
            <div className="mt-3">
              <TermsSummary
                rate={shift.hourlyRate}
                startAt={shift.startAt}
                endAt={shift.endAt}
                assistantOnSite={shift.assistantOnSite}
                technicianOnSite={shift.technicianOnSite}
                commuteReimbursementCents={shift.commuteReimbursementCents}
                accommodationReimbursementCents={shift.accommodationReimbursementCents}
              />
            </div>
            <p className="mt-3 text-sm text-slate-600">
              Worker reward: <span className="font-semibold">{formatCents(shift.totalRewardCents)}</span>
              {shift.rewardBoostCents > 0 && <> (includes your {formatCents(shift.rewardBoostCents)} boost)</>}
            </p>
            {shift.description && <p className="mt-3 whitespace-pre-line text-sm text-slate-700">{shift.description}</p>}
            {bookingId && (
              <p className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
                Booked.{" "}
                <Link to={`/org/bookings/${bookingId}`} className="font-semibold underline">
                  View the booking and its agreed terms →
                </Link>
              </p>
            )}
          </Card>

          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <CardTitle>Applicants</CardTitle>
              {shift.status === "OPEN" && matching.data && (
                <span className="text-xs text-slate-500">
                  {matching.data.count} matching worker{matching.data.count === 1 ? "" : "s"} available
                </span>
              )}
            </div>
            {shift.status === "OPEN" && !shift.assignable && (
              <p className="mb-3 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">
                This shift has started or expired, so it can no longer be assigned.
              </p>
            )}
            {appsQuery.isLoading ? (
              <Spinner className="h-5 w-5" />
            ) : applications.length === 0 ? (
              <EmptyState>No applicants yet.</EmptyState>
            ) : (
              <ul className="divide-y divide-slate-100">
                {applications.map((a) => (
                  <ApplicantRow
                    key={a.id}
                    a={a}
                    assignable={assignable}
                    busy={busy}
                    onAssign={() => {
                      if (!window.confirm(`Assign ${a.worker.fullName ?? "this applicant"} at the posted terms? Other applicants will be notified the shift is filled.`)) return;
                      void run(
                        `assign-${a.id}`,
                        () => api(`/applications/${a.id}`, { method: "PATCH", body: { action: "ASSIGN" } }),
                        "Assigned. The shift is booked.",
                      );
                    }}
                    onReview={() => a.openChangeRequest && setReviewing(a.openChangeRequest)}
                    onReject={() => {
                      if (!window.confirm(`Reject ${a.worker.fullName ?? "this applicant"}?`)) return;
                      void run(
                        `reject-${a.id}`,
                        () => api(`/applications/${a.id}`, { method: "PATCH", body: { action: "REJECT" } }),
                        "Applicant rejected",
                      );
                    }}
                  />
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Card className="h-fit">
          <CardTitle>History</CardTitle>
          <div className="mt-4">
            <ShiftTimeline shiftId={id} />
          </div>
        </Card>
      </div>

      {reviewing && (
        <ReviewModal
          request={reviewing}
          onClose={() => setReviewing(null)}
          onDone={() => {
            setReviewing(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function ApplicantRow({
  a,
  assignable,
  busy,
  onAssign,
  onReview,
  onReject,
}: {
  a: OrgApplication;
  assignable: boolean;
  busy: string | null;
  onAssign: () => void;
  onReview: () => void;
  onReject: () => void;
}) {
  const showAction = assignable && a.action !== null;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="font-semibold text-brand-navy">{a.worker.fullName ?? "Applicant"}</p>
        <p className="text-xs text-slate-500">
          {WORKER_ROLE_LABELS[a.worker.workerRole]}
          {a.worker.yearsExperience != null ? ` · ${a.worker.yearsExperience} yrs` : ""}
          {a.worker.city ? ` · ${a.worker.city}` : ""} · applied {formatDateTime(a.appliedAt)}
        </p>
        <p className="text-xs font-semibold text-slate-700">
          <RatingText rating={a.worker.rating} />
        </p>
        {a.openChangeRequest && (
          <p className="mt-1 text-xs font-medium text-blue-700">
            Requested changes: {requestStatusLabel(a.openChangeRequest, "ORGANIZATION")}
          </p>
        )}
        {a.coverNote && <p className="mt-1 text-sm text-slate-600">“{a.coverNote}”</p>}
      </div>
      <div className="flex items-center gap-2">
        <Badge status={a.status} />
        {showAction && a.action === "ASSIGN" && (
          <Button variant="success" onClick={onAssign} loading={busy === `assign-${a.id}`}>
            Assign
          </Button>
        )}
        {showAction && a.action === "REVIEW" && <Button onClick={onReview}>Review</Button>}
        {a.status === "PENDING" && (
          <Button variant="ghost" onClick={onReject} loading={busy === `reject-${a.id}`}>
            Reject
          </Button>
        )}
      </div>
    </li>
  );
}
