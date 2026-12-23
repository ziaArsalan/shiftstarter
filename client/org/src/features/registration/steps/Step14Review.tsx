import { useState } from "react";
import { StepLayout } from "../StepLayout";
import { useSubmitRegistration } from "../useRegistration";
import { PROVINCES, ROLES, SKILLS, SOFTWARE, LANGUAGES, EXPERIENCE_PLACES, WORK_TYPES, DAYS, TIME_SLOTS, TRAVEL_DISTANCES, LICENSING_BODIES } from "../constants";
import { programLabel, schoolLabel } from "@shared/lib/education";
import { FormField } from "@shared/components/FormField";
import { Input } from "@shared/components/Input";
import type { WorkerRole } from "@shared/lib/types";

interface CredentialInfo {
  id: string;
  type: string;
  fileName: string;
  status: string;
  rejectionReason?: string | null;
}

interface WorkerData {
  fullName: string | null;
  email: string;
  phone: string | null;
  province: string | null;
  workerRole: WorkerRole;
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
}

interface Props {
  worker: WorkerData;
  declarations: { questionKey: string; answer: boolean }[];
  credentials: CredentialInfo[];
  percentComplete: number;
  onBack: () => void;
  onComplete: () => void;
  onGoToStep: (step: number) => void;
}

function lookup(list: { id: string; label: string }[], ids: string[]) {
  return ids.map((id) => list.find((x) => x.id === id)?.label ?? id);
}

function Section({ title, step, children, onEdit }: { title: string; step: number; children: React.ReactNode; onEdit: (s: number) => void }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-brand-navy">{title}</h3>
        <button type="button" onClick={() => onEdit(step)} className="text-xs font-medium text-brand-blue hover:underline">
          Edit
        </button>
      </div>
      <div className="space-y-1 text-sm text-gray-700">{children}</div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="flex justify-between gap-4">
      <span className="text-gray-500">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

function Tags({ items }: { items: string[] }) {
  if (items.length === 0) return <span className="text-gray-400">None selected</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((t) => (
        <span key={t} className="rounded-full bg-brand-blue/10 px-2 py-0.5 text-xs font-medium text-brand-blue">{t}</span>
      ))}
    </div>
  );
}

const DECLARATION_LABELS: Record<string, string> = {
  eligible_to_work: "Legally eligible to work in Canada",
  criminal_conviction: "Criminal conviction without a pardon",
  liability_insurance: "Has professional liability insurance",
  licence_active: "Licence active and in good standing",
  student_enrolled: "Enrolled in or completed a pharmacy program",
  assistant_experience: "Has worked in a pharmacy before",
};

const CREDENTIAL_TYPE_LABELS: Record<string, string> = {
  ID_FRONT: "Government ID (front)",
  ID_BACK: "Government ID (back)",
  LICENSE: "Licence / college register",
  PROFILE_PHOTO: "Profile photo",
  ENROLMENT_PROOF: "Enrolment proof",
};

export function Step14Review({ worker, declarations, credentials, percentComplete, onBack, onComplete, onGoToStep }: Props) {
  const submit = useSubmitRegistration();
  const [agreed, setAgreed] = useState(false);
  const [fullName, setFullName] = useState(worker.fullName ?? "");

  const provinceName = PROVINCES.find((p) => p.id === worker.province)?.label ?? worker.province;
  const roleName = ROLES.find((r) => r.id === worker.workerRole)?.label ?? worker.workerRole;
  const isLicensed = ["PHARMACIST", "PHARMACY_TECHNICIAN"].includes(worker.workerRole);

  async function handleSubmit() {
    await submit.mutateAsync(fullName.trim());
    onComplete();
  }

  return (
    <StepLayout
      step={14}
      percentComplete={percentComplete}
      title="Review & submit"
      subtitle="Check your details before submitting."
      onBack={onBack}
      onContinue={handleSubmit}
      continueLabel="Submit registration"
      continueDisabled={!agreed || fullName.trim().length === 0}
      loading={submit.isPending}
    >
      <div className="space-y-4">
        <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-700">
          <FormField label="Full name" htmlFor="review-name" hint="As it appears on your government ID.">
            <Input
              id="review-name"
              autoComplete="name"
              maxLength={120}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </FormField>
          <Row label="Email" value={worker.email} />
        </div>

        <Section title="Province" step={2} onEdit={onGoToStep}>
          <Row label="Province" value={provinceName} />
        </Section>

        <Section title="Role" step={3} onEdit={onGoToStep}>
          <Row label="Role" value={roleName} />
          {worker.referralCode && <Row label="Referral code" value={worker.referralCode} />}
        </Section>

        {isLicensed && (
          <Section title="Licence" step={5} onEdit={onGoToStep}>
            <Row label="Licensing body" value={worker.licensingBody ?? LICENSING_BODIES[worker.province ?? ""]} />
            <Row label="Licence number" value={worker.licenseNumber} />
          </Section>
        )}

        {!isLicensed && worker.workerRole === "PHARMACY_STUDENT" && (
          <Section title="Education" step={5} onEdit={onGoToStep}>
            <Row label="School" value={schoolLabel(worker.school)} />
            <Row label="Program" value={programLabel(worker.program)} />
            <Row label="Expected graduation" value={worker.graduationYear?.toString()} />
          </Section>
        )}

        <Section title="Home area" step={6} onEdit={onGoToStep}>
          <Row label="Address" value={worker.addressLine1} />
          <Row label="City" value={worker.city} />
          <Row label="Postal code" value={worker.postalCode} />
        </Section>

        <Section title="Skills" step={7} onEdit={onGoToStep}>
          <Tags items={lookup(SKILLS, worker.skills)} />
        </Section>

        <Section title="Software" step={8} onEdit={onGoToStep}>
          <Tags items={lookup(SOFTWARE, worker.knownSoftware)} />
        </Section>

        <Section title="Languages" step={9} onEdit={onGoToStep}>
          <Tags items={lookup(LANGUAGES, worker.languages)} />
          {worker.languageOther && <Row label="Other" value={worker.languageOther} />}
        </Section>

        <Section title="Experience" step={10} onEdit={onGoToStep}>
          <Tags items={lookup(EXPERIENCE_PLACES, worker.experiencePlaces)} />
          <Row label="Experience" value={
            worker.yearsExperience != null
              ? `${worker.yearsExperience} yr${worker.yearsExperience !== 1 ? "s" : ""}${worker.monthsExperience ? ` ${worker.monthsExperience} mo` : ""}`
              : null
          } />
          <Row label="Work type" value={lookup(WORK_TYPES, worker.workType).join(", ") || null} />
        </Section>

        <Section title="Availability" step={11} onEdit={onGoToStep}>
          <div className="space-y-2">
            <div><Tags items={lookup(DAYS, worker.availabilityDays)} /></div>
            <div><Tags items={lookup(TIME_SLOTS, worker.availabilityTimes)} /></div>
          </div>
          {worker.travelDistanceKm && (
            <Row label="Travel" value={TRAVEL_DISTANCES.find((d) => d.id === String(worker.travelDistanceKm))?.label ?? `${worker.travelDistanceKm} km`} />
          )}
        </Section>

        <Section title="Contact" step={12} onEdit={onGoToStep}>
          <Row label="Phone" value={worker.phone} />
          <Row label="SMS consent" value={worker.smsConsent ? "Yes" : "No"} />
          <Row label="Email consent" value={worker.emailConsent ? "Yes" : "No"} />
        </Section>

        <Section title="Documents" step={13} onEdit={onGoToStep}>
          {credentials.length === 0 ? (
            <span className="text-gray-400">No documents uploaded</span>
          ) : (
            credentials.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2">
                <span className="text-gray-500">{CREDENTIAL_TYPE_LABELS[c.type] ?? c.type}</span>
                <span className="flex items-center gap-2">
                  <span className="text-xs text-gray-400">{c.fileName}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    c.status === "APPROVED" ? "bg-green-100 text-green-700" :
                    c.status === "REJECTED" ? "bg-red-100 text-red-700" :
                    "bg-yellow-100 text-yellow-700"
                  }`}>
                    {c.status.toLowerCase()}
                  </span>
                </span>
              </div>
            ))
          )}
        </Section>

        <Section title="Legal declarations" step={4} onEdit={onGoToStep}>
          {declarations.length === 0 ? (
            <span className="text-gray-400">No declarations recorded</span>
          ) : (
            declarations.map((d) => (
              <div key={d.questionKey} className="flex items-center gap-2">
                <span className="text-gray-600">{DECLARATION_LABELS[d.questionKey] ?? d.questionKey}:</span>
                <span className="font-medium text-gray-900">{d.answer ? "Yes" : "No"}</span>
              </div>
            ))
          )}
        </Section>

        <div className="rounded-lg border border-brand-blue/20 bg-brand-blue/5 p-4">
          <label className="flex cursor-pointer gap-3">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 h-5 w-5 rounded border-gray-300 text-brand-blue focus:ring-brand-blue"
            />
            <span className="text-sm text-gray-700">
              I confirm that all information above is accurate. I understand my registration will be reviewed by a Shift Starter admin before my account is activated.
            </span>
          </label>
        </div>

        <div className="rounded-lg bg-green-50 p-3 text-center text-sm text-green-700">
          🎉 You'll earn a <strong>$5.00 Shift Reward signup bonus</strong> once your registration is verified!
        </div>
      </div>
    </StepLayout>
  );
}
