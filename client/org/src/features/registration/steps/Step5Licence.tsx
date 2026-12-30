import { useState } from "react";
import { StepLayout } from "../StepLayout";
import { TapBubble } from "../TapBubble";
import {
  LICENSING_BODIES,
  PHARMACY_SCHOOLS_PHARMD,
  PHARMACY_SCHOOLS_TECH,
  PHARMACY_PROGRAMS,
  GRADUATION_YEARS,
  EXPERIENCE_RANGES,
} from "../constants";
import { isLicensedRole } from "@shared/lib/types";
import { useSaveStep } from "../useRegistration";

interface Props {
  workerRole: string;
  province: string | null;
  initialData: {
    licenseNumber: string | null;
    licensingBody: string | null;
    school: string | null;
    program: string | null;
    graduationYear: number | null;
    yearsExperience: number | null;
  };
  percentComplete: number;
  onBack: () => void;
  onComplete: () => void;
}

export function Step5Licence({ workerRole, province, initialData, percentComplete, onBack, onComplete }: Props) {
  const isLicensed = isLicensedRole(workerRole);
  const isStudent = workerRole === "PHARMACY_STUDENT";
  const isTech = workerRole === "PHARMACY_TECHNICIAN";

  const autoBody = province ? LICENSING_BODIES[province] ?? "" : "";

  const [licenseNumber, setLicenseNumber] = useState(initialData.licenseNumber ?? "");
  const [licensingBody] = useState(initialData.licensingBody ?? autoBody);
  const [school, setSchool] = useState(initialData.school ?? "");
  const [program, setProgram] = useState(initialData.program ?? "");
  const [gradYear, setGradYear] = useState(initialData.graduationYear?.toString() ?? "");
  const savedYears = initialData.yearsExperience;
  const savedRange = savedYears == null ? "" : (EXPERIENCE_RANGES.find((r) => savedYears < r.below)?.id ?? "");
  const [range, setRange] = useState(savedRange);

  const save = useSaveStep();

  // CCAPP-accredited schools filtered by role
  const schoolList = isTech
    ? [...PHARMACY_SCHOOLS_TECH, { id: "OTHER_SCHOOL", label: "Other / not listed" }]
    : [...PHARMACY_SCHOOLS_PHARMD, { id: "OTHER_SCHOOL", label: "Other / not listed" }];

  const canContinue = isLicensed
    ? licenseNumber.trim().length > 0
    : isStudent
      ? school.length > 0
      : range.length > 0;

  async function handleContinue() {
    const data: Record<string, unknown> = {};
    if (isLicensed) {
      data.licenseNumber = licenseNumber.trim();
      data.licensingBody = licensingBody;
      data.licensingBodyProvince = province;
    }
    if (isStudent) {
      data.school = school;
      if (program) data.program = program;
      data.graduationYear = gradYear ? Number(gradYear) : null;
    }
    // Same range as saved: keep the exact years given on step 10.
    if (!isLicensed && !isStudent && range !== savedRange) {
      data.yearsExperience = EXPERIENCE_RANGES.find((r) => r.id === range)?.years;
    }
    await save.mutateAsync({ step: 5, data });
    onComplete();
  }

  return (
    <StepLayout
      step={5}
      percentComplete={percentComplete}
      title={isLicensed ? "Your licence" : isStudent ? "Your school" : "Experience"}
      subtitle={
        isLicensed
          ? `Your licensing body is auto-filled from your province. Type only the licence number.`
          : isStudent
            ? "CCAPP-accredited programs only. Tap your school."
            : "How long have you been in pharmacy?"
      }
      onBack={onBack}
      onContinue={handleContinue}
      continueDisabled={!canContinue}
      loading={save.isPending}
    >
      {isLicensed && (
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Licensing body</label>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
              {licensingBody || "Select a province first"}
            </div>
            <p className="mt-1 text-xs text-slate-400">Auto-filled from your province. If licensed elsewhere, change province on the previous step.</p>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Licence number</label>
            <input
              type="text"
              value={licenseNumber}
              onChange={(e) => setLicenseNumber(e.target.value)}
              placeholder="Enter your licence number as it appears on your college registration"
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
            />
          </div>
        </div>
      )}
      {isStudent && (
        <div className="space-y-6">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">School</label>
            <TapBubble
              options={schoolList}
              selected={school ? [school] : []}
              onChange={(ids) => setSchool(ids[0] ?? "")}
              columns={2}
            />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Program</label>
            <TapBubble
              options={PHARMACY_PROGRAMS}
              selected={program ? [program] : []}
              onChange={(ids) => setProgram(ids[0] ?? "")}
              columns={2}
            />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">
              Expected graduation year <span className="text-slate-400">(optional)</span>
            </label>
            <TapBubble
              options={GRADUATION_YEARS}
              selected={gradYear ? [gradYear] : []}
              onChange={(ids) => setGradYear(ids[0] ?? "")}
              columns={4}
            />
          </div>
        </div>
      )}
      {!isLicensed && !isStudent && (
        <TapBubble
          options={EXPERIENCE_RANGES}
          selected={range ? [range] : []}
          onChange={(ids) => setRange(ids[0] ?? "")}
          columns={2}
        />
      )}
    </StepLayout>
  );
}
