import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiBlob, ApiError } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { Card } from "@shared/components/Card";
import { Badge } from "@shared/components/Badge";
import { Textarea } from "@shared/components/Input";
import { Spinner } from "@shared/components/Spinner";
import { programLabel, schoolLabel } from "@shared/lib/education";
import { useToast } from "@shared/components/Toast";

interface WorkerDetail {
  id: string;
  workerRole: string;
  registrationStatus: string;
  province: string | null;
  licenseNumber: string | null;
  licensingBody: string | null;
  school: string | null;
  program: string | null;
  graduationYear: number | null;
  skills: string[];
  knownSoftware: string[];
  languages: string[];
  languageOther: string | null;
  experiencePlaces: string[];
  yearsExperience: number | null;
  monthsExperience: number | null;
  workType: string[];
  availabilityDays: string[];
  availabilityTimes: string[];
  travelDistanceKm: number | null;
  addressLine1: string | null;
  city: string | null;
  postalCode: string | null;
  smsConsent: boolean;
  emailConsent: boolean;
  referralCode: string | null;
  registrationStep: number;
  updatedAt: string;
  profile: {
    email: string;
    fullName: string | null;
    phone: string | null;
    createdAt: string;
  };
  credentials: {
    id: string;
    type: string;
    status: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: string;
    rejectionReason: string | null;
  }[];
  legalDeclarations: {
    questionKey: string;
    questionText: string;
    answer: boolean;
    attestedAt: string;
  }[];
  declarationsToReview: string[];
  unansweredDeclarations: string[];
  missingDocuments: string[];
  activity: {
    id: string;
    action: string;
    adminName: string;
    createdAt: string;
    detail: { reason?: string; document?: string; documents?: string[] } | null;
  }[];
}

const ACTION_LABELS: Record<string, string> = {
  REGISTRATION_APPROVED: "Approved the registration",
  REGISTRATION_REJECTED: "Sent the registration back",
  REGISTRATION_REVOKED: "Revoked verification",
  CREDENTIAL_APPROVED: "Approved a document",
  CREDENTIAL_REJECTED: "Rejected a document",
  DOCUMENT_VIEWED: "Viewed a document",
};

const ROLE_LABELS: Record<string, string> = {
  PHARMACIST: "Pharmacist",
  PHARMACY_TECHNICIAN: "Pharmacy Technician",
  PHARMACY_ASSISTANT: "Pharmacy Assistant",
  PHARMACY_INTERN: "Pharmacy Intern",
  PHARMACY_STUDENT: "Pharmacy Student",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">{title}</h3>
      {children}
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string | number | boolean | null | undefined }) {
  if (value == null) return null;
  const display = typeof value === "boolean" ? (value ? "Yes" : "No") : String(value);
  return (
    <div className="flex justify-between gap-4 border-b border-slate-50 py-1.5 last:border-0">
      <span className="text-sm text-slate-500">{label}</span>
      <span className="text-right text-sm font-medium text-brand-navy">{display}</span>
    </div>
  );
}

function Tags({ items }: { items: string[] }) {
  if (items.length === 0) return <span className="text-xs text-slate-400">None</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((t) => (
        <span key={t} className="rounded-full bg-brand-blue/10 px-2 py-0.5 text-xs font-medium text-brand-blue">
          {t.replace(/_/g, " ")}
        </span>
      ))}
    </div>
  );
}

export function VerificationDetailPage() {
  const { workerId } = useParams<{ workerId: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { notify } = useToast();
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [rejectedDocs, setRejectedDocs] = useState<string[]>([]);
  const [viewingDoc, setViewingDoc] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-verification-detail", workerId],
    queryFn: () => api<{ worker: WorkerDetail }>(`/admin/verification/${workerId}`),
    enabled: !!workerId,
  });

  const decideMutation = useMutation({
    mutationFn: (vars: { action: "approve" | "reject"; reason?: string; rejectedCredentialIds?: string[] }) =>
      api(`/admin/verification/${workerId}/decide`, {
        method: "POST",
        body: vars,
      }),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["admin-verification"] });
      qc.invalidateQueries({ queryKey: ["admin-verification-detail", workerId] });
      notify(
        vars.action === "approve"
          ? "Registration approved — $5 bonus credited"
          : "Registration returned for attention",
        "success",
      );
      navigate("/admin/verification");
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.message : "Decision failed", "error");
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (vars: { reason: string }) =>
      api(`/admin/verification/${workerId}/revoke`, {
        method: "POST",
        body: vars,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-verification"] });
      qc.invalidateQueries({ queryKey: ["admin-verification-detail", workerId] });
      notify("Verification revoked — bonus reversed", "success");
      navigate("/admin/verification");
    },
    onError: (err) => {
      notify(err instanceof ApiError ? err.message : "Revocation failed", "error");
    },
  });

  async function handleViewDoc(credentialId: string) {
    setViewingDoc(credentialId);
    try {
      const blob = await apiBlob(`/admin/credentials/${credentialId}/file`);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      qc.invalidateQueries({ queryKey: ["admin-verification-detail", workerId] }); // The view is in the activity log.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : "Unable to open file", "error");
    } finally {
      setViewingDoc(null);
    }
  }

  function handleReject() {
    if (!reason.trim()) {
      setReasonError("A reason is required when rejecting.");
      return;
    }
    setReasonError("");
    decideMutation.mutate({ action: "reject", reason: reason.trim(), rejectedCredentialIds: rejectedDocs });
  }

  if (isLoading || !data) {
    return <div className="flex justify-center py-20"><Spinner /></div>;
  }

  const w = data.worker;
  const canDecide = w.registrationStatus === "SUBMITTED" || w.registrationStatus === "PENDING_REVIEW";

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate("/admin/verification")}
          className="text-sm text-brand-blue hover:underline"
        >
          &larr; Back to queue
        </button>
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-brand-navy">
            {w.profile.fullName ?? w.profile.email}
          </h1>
          <p className="text-sm text-slate-500">{w.profile.email}</p>
        </div>
        <Badge
          status={
            w.registrationStatus === "VERIFIED" ? "APPROVED" :
            w.registrationStatus === "NEEDS_ATTENTION" || w.registrationStatus === "REJECTED" ? "REJECTED" :
            "PENDING"
          }
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Section title="Profile">
          <Row label="Role" value={ROLE_LABELS[w.workerRole] ?? w.workerRole} />
          <Row label="Province" value={w.province} />
          <Row label="Phone" value={w.profile.phone} />
          <Row label="Address" value={w.addressLine1} />
          <Row label="City" value={w.city} />
          <Row label="Postal code" value={w.postalCode} />
          <Row label="Referral code" value={w.referralCode} />
          <Row label="Registered" value={new Date(w.profile.createdAt).toLocaleDateString()} />
        </Section>

        <Section title="Licence / Education">
          {w.licenseNumber ? (
            <>
              <Row label="Licence #" value={w.licenseNumber} />
              <Row label="Licensing body" value={w.licensingBody} />
            </>
          ) : w.school ? (
            <>
              <Row label="School" value={schoolLabel(w.school)} />
              <Row label="Program" value={programLabel(w.program)} />
              <Row label="Expected graduation" value={w.graduationYear?.toString() ?? null} />
            </>
          ) : (
            <p className="text-sm text-slate-400">N/A for this role</p>
          )}
          <Row
            label="Experience"
            value={
              w.yearsExperience != null
                ? `${w.yearsExperience} yr${w.yearsExperience !== 1 ? "s" : ""}${w.monthsExperience ? ` ${w.monthsExperience} mo` : ""}`
                : null
            }
          />
        </Section>

        <Section title="Skills & software">
          <div className="mb-2">
            <p className="mb-1 text-xs font-medium text-slate-500">Skills</p>
            <Tags items={w.skills} />
          </div>
          <div className="mb-2">
            <p className="mb-1 text-xs font-medium text-slate-500">Software</p>
            <Tags items={w.knownSoftware} />
          </div>
          <div>
            <p className="mb-1 text-xs font-medium text-slate-500">Languages</p>
            <Tags items={w.languages} />
            {w.languageOther && <span className="ml-1 text-xs text-slate-500">+ {w.languageOther}</span>}
          </div>
        </Section>

        <Section title="Availability & preferences">
          <div className="mb-2">
            <p className="mb-1 text-xs font-medium text-slate-500">Days</p>
            <Tags items={w.availabilityDays} />
          </div>
          <div className="mb-2">
            <p className="mb-1 text-xs font-medium text-slate-500">Times</p>
            <Tags items={w.availabilityTimes} />
          </div>
          <Row label="Travel" value={w.travelDistanceKm ? `${w.travelDistanceKm} km` : null} />
          <div className="mb-2">
            <p className="mb-1 text-xs font-medium text-slate-500">Work type</p>
            <Tags items={w.workType} />
          </div>
          <div className="mb-2">
            <p className="mb-1 text-xs font-medium text-slate-500">Workplaces</p>
            <Tags items={w.experiencePlaces} />
          </div>
          <Row label="SMS consent" value={w.smsConsent} />
          <Row label="Email consent" value={w.emailConsent} />
        </Section>
      </div>

      <Section title="Legal declarations">
        {w.unansweredDeclarations.length > 0 && w.legalDeclarations.length > 0 && (
          <p className="mb-3 text-sm font-medium text-red-600">
            {w.unansweredDeclarations.length} required question{w.unansweredDeclarations.length !== 1 ? "s have" : " has"} no answer.
          </p>
        )}
        {w.legalDeclarations.length === 0 ? (
          <p className="text-sm text-slate-400">No declarations submitted.</p>
        ) : (
          <div className="space-y-2">
            {w.legalDeclarations.map((d) => {
              const needsReview = w.declarationsToReview.includes(d.questionKey);
              return (
              <div key={d.questionKey} className="flex items-start gap-3">
                <span className={`mt-0.5 inline-block h-5 w-5 shrink-0 rounded-full text-center text-xs font-bold leading-5 ${needsReview ? "bg-amber-100 text-amber-800" : "bg-green-100 text-green-700"}`}>
                  {d.answer ? "Y" : "N"}
                </span>
                <div>
                  <p className="text-sm text-brand-navy">{d.questionText}</p>
                  {needsReview && <p className="text-xs font-semibold text-amber-800">Answered {d.answer ? "Yes" : "No"}. Check before approving.</p>}
                  <p className="text-xs text-slate-400">{new Date(d.attestedAt).toLocaleString()}</p>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </Section>

      <Section title="Uploaded documents">
        {canDecide && w.missingDocuments.length > 0 && (
          <p className="mb-3 text-sm font-medium text-red-600">
            Still needed: {w.missingDocuments.map((d) => d.replace(/_/g, " ")).join(", ")}. You can't approve until then.
          </p>
        )}
        {w.credentials.length === 0 ? (
          <p className="text-sm text-slate-400">No documents uploaded.</p>
        ) : (
          <div className="space-y-2">
            {w.credentials.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-md border border-slate-100 bg-slate-50 px-3 py-2">
                <div>
                  <p className="text-sm font-medium text-brand-navy">{c.type.replace(/_/g, " ")}</p>
                  <p className="text-xs text-slate-500">
                    {c.fileName} · {(c.sizeBytes / 1024).toFixed(0)} KB · {new Date(c.createdAt).toLocaleDateString()}
                  </p>
                  {c.rejectionReason && (
                    <p className="mt-0.5 text-xs text-red-600">Reason: {c.rejectionReason}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Badge status={c.status as "PENDING" | "APPROVED" | "REJECTED"} />
                  <Button
                    variant="ghost"
                    onClick={() => handleViewDoc(c.id)}
                    loading={viewingDoc === c.id}
                  >
                    View
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Activity">
        {w.activity.length === 0 ? (
          <p className="text-sm text-slate-500">No admin has viewed a document or made a decision yet.</p>
        ) : (
          <ul className="space-y-2">
            {w.activity.map((a) => {
              const docs = a.detail?.documents ?? (a.detail?.document ? [a.detail.document] : []);
              return (
                <li key={a.id} className="text-sm text-brand-navy">
                  {ACTION_LABELS[a.action] ?? a.action}
                  {docs.length > 0 && `: ${docs.map((d) => d.replace(/_/g, " ")).join(", ")}`}
                  {a.detail?.reason && <span className="block text-xs text-slate-600">Reason: {a.detail.reason}</span>}
                  <span className="block text-xs text-slate-500">
                    {a.adminName}, {new Date(a.createdAt).toLocaleString()}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {canDecide && (
        <Card>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">Decision</h3>
          <Textarea
            rows={3}
            placeholder="Rejection reason (required to reject, optional for approval)"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setReasonError("");
            }}
          />
          {reasonError && (
            <p role="alert" className="mt-1 text-sm font-medium text-red-600">{reasonError}</p>
          )}
          {w.credentials.some((c) => c.status !== "REJECTED") && (
            <fieldset className="mt-3">
              <legend className="text-sm font-medium text-brand-navy">
                If rejecting: which documents must the worker replace?
              </legend>
              {w.credentials
                .filter((c) => c.status !== "REJECTED")
                .map((c) => (
                  <label key={c.id} className="mt-2 flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={rejectedDocs.includes(c.id)}
                      onChange={(e) =>
                        setRejectedDocs((ids) => (e.target.checked ? [...ids, c.id] : ids.filter((x) => x !== c.id)))
                      }
                    />
                    {c.type.replace(/_/g, " ")} <span className="text-xs text-slate-500">({c.fileName})</span>
                  </label>
                ))}
            </fieldset>
          )}
          <div className="mt-4 flex justify-end gap-3">
            <Button
              variant="danger"
              onClick={handleReject}
              loading={decideMutation.isPending && decideMutation.variables?.action === "reject"}
            >
              Reject
            </Button>
            <Button
              onClick={() => decideMutation.mutate({ action: "approve", reason: reason.trim() || undefined })}
              loading={decideMutation.isPending && decideMutation.variables?.action === "approve"}
            >
              Approve & credit $5 bonus
            </Button>
          </div>
        </Card>
      )}

      {w.registrationStatus === "VERIFIED" && (
        <Card>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-red-500">Revoke verification</h3>
          <p className="mb-3 text-sm text-slate-600">
            Revoking verification will reverse the $5 signup bonus, block the worker from applying to shifts,
            and send them a notification. This action should only be used for fraud or policy violations.
          </p>
          <Textarea
            rows={3}
            placeholder="Reason for revocation (required)"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setReasonError("");
            }}
          />
          {reasonError && (
            <p role="alert" className="mt-1 text-sm font-medium text-red-600">{reasonError}</p>
          )}
          <div className="mt-4 flex justify-end">
            <Button
              variant="danger"
              onClick={() => {
                if (!reason.trim()) {
                  setReasonError("A reason is required to revoke verification.");
                  return;
                }
                setReasonError("");
                revokeMutation.mutate({ reason: reason.trim() });
              }}
              loading={revokeMutation.isPending}
            >
              Revoke verification & reverse bonus
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
