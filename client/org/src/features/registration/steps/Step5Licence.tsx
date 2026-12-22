import { useState } from "react";
import { StepLayout } from "../StepLayout";
import { TapBubble } from "../TapBubble";
import { LICENSING_BODIES, PHARMACY_SCHOOLS, PHARMACY_PROGRAMS } from "../constants";
import { useSaveStep } from "../useRegistration";

interface Props {
  workerRole: string;
  province: string | null;
  initialData: {
    licenseNumber: string | null;
    licensingBody: string | null;
    school: string | null;
    program: string | null;
    yearsExperience: number | null;
  };
  percentComplete: number;
  onBack: () => void;
  onComplete: () => void;
}

export function Step5Licence({ workerRole, province, initialData, percentComplete, onBack, onComplete }: Props) {
  const isLicensed = workerRole === "PHARMACIST" || workerRole === "PHARMACY_TECHNICIAN";
  const isStudent = workerRole === "PHARMACY_STUDENT";

  const autoBody = province ? LICENSING_BODIES[province] ?? "" : "";

  const [licenseNumber, setLicenseNumber] = useState(initialData.licenseNumber ?? "");
  const [licensingBody] = useState(initialData.licensingBody ?? autoBody);
  const [school, setSchool] = useState(initialData.school ?? "");
  const [otherSchool, setOtherSchool] = useState("");
  const [program, setProgram] = useState(initialData.program ?? "");
  const [otherProgram, setOtherProgram] = useState("");
  const [years, setYears] = useState(initialData.yearsExperience?.toString() ?? "");

  const save = useSaveStep();

  const effectiveSchool = school === "OTHER_SCHOOL" ? otherSchool.trim() : school;
  const effectiveProgram = program === "OTHER_PROGRAM" ? otherProgram.trim() : program;

  const canContinue = isLicensed
    ? licenseNumber.trim().length > 0
    : isStudent
      ? effectiveSchool.length > 0
      : true;

  async function handleContinue() {
    const data: Record<string, unknown> = {};
    if (isLicensed) {
      data.licenseNumber = licenseNumber.trim();
      data.licensingBody = licensingBody;
      data.licensingBodyProvince = province;
    }
    if (isStudent) {
      data.school = effectiveSchool;
      if (effectiveProgram) data.program = effectiveProgram;
    }
    if (!isLicensed && !isStudent && years.trim()) {
      data.yearsExperience = Number(years);
    }
    await save.mutateAsync({ step: 5, data });
    onComplete();
  }

  return (
    <StepLayout
      step={5}
      totalSteps={13}
      percentComplete={percentComplete}
      title={isLicensed ? "Your licence" : isStudent ? "Your school" : "Experience"}
      subtitle={
        isLicensed
          ? "Enter your professional licence details"
          : isStudent
            ? "Tell us about your pharmacy program"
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
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
              {licensingBody || "Select a province first"}
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Licence number</label>
            <input
              type="text"
              value={licenseNumber}
              onChange={(e) => setLicenseNumber(e.target.value)}
              placeholder="Enter your licence number"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
            />
          </div>
        </div>
      )}
      {isStudent && (
        <div className="space-y-6">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">School / University</label>
            <TapBubble
              options={PHARMACY_SCHOOLS}
              selected={school ? [school] : []}
              onChange={(ids) => setSchool(ids[0] ?? "")}
              columns={2}
            />
            {school === "OTHER_SCHOOL" && (
              <input
                type="text"
                value={otherSchool}
                onChange={(e) => setOtherSchool(e.target.value)}
                placeholder="Enter your school name"
                className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
              />
            )}
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">
              Program <span className="text-slate-400">(optional)</span>
            </label>
            <TapBubble
              options={PHARMACY_PROGRAMS}
              selected={program ? [program] : []}
              onChange={(ids) => setProgram(ids[0] ?? "")}
              columns={2}
            />
            {program === "OTHER_PROGRAM" && (
              <input
                type="text"
                value={otherProgram}
                onChange={(e) => setOtherProgram(e.target.value)}
                placeholder="Enter your program name"
                className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
              />
            )}
          </div>
        </div>
      )}
      {!isLicensed && !isStudent && (
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Years of experience</label>
          <input
            type="number"
            min={0}
            max={80}
            value={years}
            onChange={(e) => setYears(e.target.value)}
            placeholder="0"
            className="w-32 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
          />
        </div>
      )}
    </StepLayout>
  );
}
