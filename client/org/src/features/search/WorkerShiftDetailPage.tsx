import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Badge } from "@shared/components/Badge";
import { Button } from "@shared/components/Button";
import { Card, CardTitle } from "@shared/components/Card";
import { FormField } from "@shared/components/FormField";
import { Textarea } from "@shared/components/Input";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";
import { WORKER_ROLE_LABELS } from "@shared/lib/types";
import { useAuth } from "@shared/features/auth/AuthContext";
import {
  formatCents,
  shiftTerms,
  type Shift,
  type WorkerApplication,
} from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { ChainLogo, ErrorBanner, RewardPill, TermsSummary } from "../shifts/ShiftBits";
import { TermsEditor } from "../changeRequests/TermsEditor";
import { changeCount, diffTerms, termsToForm } from "../changeRequests/terms";

/** /worker/shifts/:id — shift detail and apply (optionally with requested changes). */
export function WorkerShiftDetailPage() {
  const { id = "" } = useParams();
  const shiftQuery = useQuery({
    queryKey: ["worker-shift", id],
    queryFn: () => api<{ shift: Shift }>(`/shifts/${id}`),
  });
  const myApps = useQuery({
    queryKey: ["my-applications"],
    queryFn: () => api<{ applications: WorkerApplication[] }>("/workers/me/applications?pageSize=100"),
  });

  if (shiftQuery.isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner />
      </div>
    );
  }
  const shift = shiftQuery.data?.shift;
  if (!shift) {
    return (
      <div className="space-y-3">
        <ErrorBanner message={apiErrorText(shiftQuery.error)} />
        <Link to="/worker/shifts" className="text-sm font-semibold text-brand-blue hover:underline">
          ← Back to search
        </Link>
      </div>
    );
  }
  const mine = myApps.data?.applications.find((a) => a.shiftId === shift.id && a.status !== "WITHDRAWN") ?? null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link to="/worker/shifts" className="text-sm font-semibold text-brand-blue hover:underline">
        ← Back to search
      </Link>
      <div className="flex items-start gap-4">
        <ChainLogo chain={shift.chain} fallbackName={shift.organization.name} size="lg" />
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-brand-navy">{WORKER_ROLE_LABELS[shift.roleRequired]}</h1>
          <p className="text-slate-600">
            {shift.chain?.name ?? shift.organization.name} · {shift.location.name}
          </p>
          <p className="text-sm text-slate-500">
            {shift.location.addressLine1}, {shift.location.city}, {shift.location.state}
            {shift.distanceKm !== null && ` · ${shift.distanceKm} km away`}
          </p>
          <div className="mt-2">
            <RewardPill totalCents={shift.totalRewardCents} boostCents={shift.rewardBoostCents} />
          </div>
        </div>
      </div>

      <Card>
        <CardTitle>{shift.title}</CardTitle>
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
          Shift reward: <span className="font-semibold">{formatCents(shift.totalRewardCents)}</span> (
          {formatCents(shift.baseRewardCents)} base
          {shift.rewardBoostCents > 0 && ` + ${formatCents(shift.rewardBoostCents)} boost from the pharmacy`})
        </p>
        {shift.requiredCredentials.length > 0 && (
          <p className="mt-2 text-sm text-slate-600">
            Required documents: {shift.requiredCredentials.map((c) => c.replace(/_/g, " ").toLowerCase()).join(", ")}
          </p>
        )}
        {shift.description && <p className="mt-3 whitespace-pre-line text-sm text-slate-700">{shift.description}</p>}
      </Card>

      {mine ? (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Your application</CardTitle>
            <Badge status={mine.status} />
          </div>
          <p className="mt-2 text-sm text-slate-600">
            {mine.status === "ACCEPTED"
              ? "You're booked on this shift."
              : mine.hasOpenChangeRequest
                ? "You have requested changes. The pharmacy will accept, counter or decline."
                : "You've applied. We'll notify you when the pharmacy responds."}
          </p>
          <Link
            to={mine.booking ? `/worker/bookings/${mine.booking.id}` : "/worker/applications"}
            className="mt-3 inline-block text-sm font-semibold text-brand-blue hover:underline"
          >
            {mine.booking ? "View booking →" : "Go to my applications →"}
          </Link>
        </Card>
      ) : shift.assignable ? (
        <VerifiedGate>
          <ApplyPanel shift={shift} />
        </VerifiedGate>
      ) : (
        <Card>
          <p className="text-sm text-slate-600">This shift is no longer open for applications.</p>
        </Card>
      )}
    </div>
  );
}

function ApplyPanel({ shift }: { shift: Shift }) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const posted = useMemo(() => shiftTerms(shift), [shift]);
  const [coverNote, setCoverNote] = useState("");
  const [requesting, setRequesting] = useState(false);
  const [form, setForm] = useState(() => termsToForm(posted));
  const [changeNote, setChangeNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const diff = useMemo(() => diffTerms(posted, form), [posted, form]);
  const count = changeCount(diff.changes);
  const hasErrors = Object.keys(diff.errors).length > 0;
  // Request-changes mode: Submit stays disabled until a field actually differs.
  const disabled = requesting && (count === 0 || hasErrors);

  async function submit() {
    if (disabled) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/shifts/${shift.id}/applications`, {
        method: "POST",
        body: {
          coverNote: coverNote.trim() || undefined,
          ...(requesting ? { changes: diff.changes, changeNote: changeNote.trim() || undefined } : {}),
        },
      });
      notify(requesting ? "Applied with your requested changes" : "Application sent", "success");
      void queryClient.invalidateQueries({ queryKey: ["my-applications"] });
      void queryClient.invalidateQueries({ queryKey: ["shift-search"] });
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle>Apply</CardTitle>
      <p className="mb-4 text-sm text-slate-600">
        Apply at the posted terms, or ask for changes. The pharmacy can accept (you&apos;re booked), counter, or
        decline (you stay in the running at the posted terms).
      </p>
      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      )}
      <FormField label="Message to the pharmacy (optional)" htmlFor="cover-note">
        <Textarea id="cover-note" rows={2} maxLength={2000} value={coverNote} onChange={(e) => setCoverNote(e.target.value)} />
      </FormField>

      <div className="mt-4 rounded-lg border border-slate-200">
        <label className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm font-medium text-brand-navy">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-slate-300"
            checked={requesting}
            onChange={(e) => {
              setRequesting(e.target.checked);
              if (!e.target.checked) setForm(termsToForm(posted));
            }}
          />
          Request changes to the terms
        </label>
        {requesting && (
          <div className="space-y-4 border-t border-slate-200 p-3">
            <TermsEditor reference={posted} value={form} onChange={setForm} diff={diff} idPrefix="apply" />
            <FormField label="Why these changes? (optional)" htmlFor="change-note">
              <Textarea id="change-note" rows={2} maxLength={1000} value={changeNote} onChange={(e) => setChangeNote(e.target.value)} />
            </FormField>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
        {requesting && (
          <span className="text-xs text-slate-500">
            {hasErrors
              ? "Fix the highlighted fields."
              : count === 0
                ? "Change at least one term to request changes."
                : `${count} term${count === 1 ? "" : "s"} changed`}
          </span>
        )}
        <Button onClick={submit} loading={busy} disabled={disabled}>
          {requesting ? "Apply with changes" : "Apply at posted terms"}
        </Button>
      </div>
    </Card>
  );
}

function VerifiedGate({ children }: { children: React.ReactNode }) {
  const { me } = useAuth();
  const status = me?.worker?.registrationStatus;

  if (status === "VERIFIED") return <>{children}</>;

  return (
    <Card>
      <div className="text-center">
        <p className="font-semibold text-brand-navy">Complete your registration to apply</p>
        <p className="mt-1 text-sm text-slate-600">
          {status === "SUBMITTED" || status === "PENDING_REVIEW"
            ? "Your registration is under review. You'll be able to apply once verified."
            : "Finish your registration and get verified before applying to shifts."}
        </p>
        {status !== "SUBMITTED" && status !== "PENDING_REVIEW" && (
          <Link
            to="/register/wizard"
            className="mt-3 inline-block rounded-lg bg-brand-blue px-4 py-2 text-sm font-medium text-white hover:bg-brand-blue/90"
          >
            Complete registration
          </Link>
        )}
      </div>
    </Card>
  );
}
