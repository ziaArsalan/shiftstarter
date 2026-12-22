import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Spinner } from "@shared/components/Spinner";
import { useRegistrationProgress } from "./useRegistration";
import { Step1EmailOtp } from "./steps/Step1EmailOtp";
import { Step2Province } from "./steps/Step2Province";
import { Step3Role } from "./steps/Step3Role";
import { Step4Declarations } from "./steps/Step4Declarations";
import { Step5Licence } from "./steps/Step5Licence";
import { Step6HomeArea } from "./steps/Step6HomeArea";
import { Step7Skills } from "./steps/Step7Skills";
import { Step8Software } from "./steps/Step8Software";
import { Step9Languages } from "./steps/Step9Languages";
import { Step10Experience } from "./steps/Step10Experience";
import { Step11Availability } from "./steps/Step11Availability";
import { Step12Mobile } from "./steps/Step12Mobile";
import { Step13Documents } from "./steps/Step13Documents";
import { Step14Review } from "./steps/Step14Review";

const TOTAL_STEPS = 14;

export function RegistrationWizard() {
  const navigate = useNavigate();
  const { data, isLoading, refetch } = useRegistrationProgress();

  const [step, setStep] = useState<number | null>(null);

  useEffect(() => {
    if (data && step === null) {
      if (data.registrationStatus === "VERIFIED") {
        navigate("/worker", { replace: true });
        return;
      }
      if (data.registrationStatus === "SUBMITTED" || data.registrationStatus === "PENDING_REVIEW") {
        setStep(TOTAL_STEPS + 1);
        return;
      }
      setStep(Math.max(1, data.currentStep));
    }
  }, [data, step, navigate]);

  const goNext = useCallback(() => {
    refetch();
    setStep((s) => (s ?? 1) + 1);
  }, [refetch]);

  const goBack = useCallback(() => {
    setStep((s) => Math.max(1, (s ?? 1) - 1));
  }, []);

  const goToStep = useCallback((s: number) => {
    setStep(s);
  }, []);

  if (isLoading || !data || step === null) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const w = data.worker;
  const pct = data.percentComplete;
  const email = w.email;

  if (step > TOTAL_STEPS) {
    return (
      <div className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-4 py-6 text-center">
        <div className="mb-4 text-5xl">🎉</div>
        <h1 className="mb-2 text-2xl font-bold text-brand-navy">Registration submitted!</h1>
        <p className="mb-6 text-sm text-gray-600">
          A Shift Starter admin will review your registration. You&apos;ll receive a notification once
          your account is verified. Your <strong>$5.00 signup bonus</strong> will be credited after verification.
        </p>
        <button
          type="button"
          onClick={() => navigate("/")}
          className="rounded-lg bg-brand-blue px-6 py-2.5 text-sm font-medium text-white hover:bg-brand-blue/90"
        >
          Go to home
        </button>
      </div>
    );
  }

  switch (step) {
    case 1:
      return <Step1EmailOtp email={email} percentComplete={pct} onComplete={goNext} />;

    case 2:
      return (
        <Step2Province
          initialProvince={w.province}
          percentComplete={pct}
          onBack={goBack}
          onComplete={goNext}
        />
      );

    case 3:
      return (
        <Step3Role
          initialRole={w.workerRole}
          initialReferralCode={w.referralCode}
          percentComplete={pct}
          onBack={goBack}
          onComplete={goNext}
        />
      );

    case 4:
      return (
        <Step4Declarations
          workerRole={w.workerRole}
          percentComplete={pct}
          onBack={goBack}
          onComplete={goNext}
        />
      );

    case 5:
      return (
        <Step5Licence
          workerRole={w.workerRole}
          province={w.province}
          initialData={{
            licenseNumber: w.licenseNumber,
            licensingBody: w.licensingBody,
            school: w.school,
            program: w.program,
            yearsExperience: w.yearsExperience,
          }}
          percentComplete={pct}
          onBack={goBack}
          onComplete={goNext}
        />
      );

    case 6:
      return (
        <Step6HomeArea
          initialData={{
            addressLine1: w.addressLine1 ?? "",
            city: w.city ?? "",
            postalCode: w.postalCode ?? "",
            state: w.state ?? null,
            latitude: w.latitude ?? null,
            longitude: w.longitude ?? null,
          }}
          percentComplete={pct}
          onBack={goBack}
          onComplete={goNext}
        />
      );

    case 7:
      return (
        <Step7Skills
          initialSkills={w.skills}
          percentComplete={pct}
          onBack={goBack}
          onComplete={goNext}
        />
      );

    case 8:
      return (
        <Step8Software
          initialSoftware={w.knownSoftware}
          percentComplete={pct}
          onBack={goBack}
          onComplete={goNext}
        />
      );

    case 9:
      return (
        <Step9Languages
          initialLanguages={w.languages}
          initialOther={w.languageOther}
          percentComplete={pct}
          onBack={goBack}
          onComplete={goNext}
        />
      );

    case 10:
      return (
        <Step10Experience
          initialData={{
            experiencePlaces: w.experiencePlaces,
            yearsExperience: w.yearsExperience,
            monthsExperience: w.monthsExperience,
            workType: w.workType,
          }}
          percentComplete={pct}
          onBack={goBack}
          onComplete={goNext}
        />
      );

    case 11:
      return (
        <Step11Availability
          initialData={{
            availabilityDays: w.availabilityDays,
            availabilityTimes: w.availabilityTimes,
            travelDistanceKm: w.travelDistanceKm,
          }}
          percentComplete={pct}
          onBack={goBack}
          onComplete={goNext}
        />
      );

    case 12:
      return (
        <Step12Mobile
          initialData={{
            phone: w.phone ?? "",
            smsConsent: w.smsConsent,
            emailConsent: w.emailConsent,
          }}
          percentComplete={pct}
          onBack={goBack}
          onComplete={goNext}
        />
      );

    case 13: {
      const existingDocs: Record<string, { id: string; fileName: string; status: string; rejectionReason?: string | null }> = {};
      if (data.worker.credentials) {
        for (const c of data.worker.credentials as Array<{ id: string; type: string; fileName: string; status: string; rejectionReason?: string | null }>) {
          existingDocs[c.type] = c;
        }
      }
      return (
        <Step13Documents
          role={w.workerRole}
          existingDocs={existingDocs}
          percentComplete={pct}
          onBack={goBack}
          onComplete={goNext}
        />
      );
    }

    case 14:
      return (
        <Step14Review
          worker={{
            fullName: w.fullName,
            email: w.email,
            phone: w.phone,
            province: w.province,
            workerRole: w.workerRole,
            licenseNumber: w.licenseNumber,
            licensingBody: w.licensingBody,
            school: w.school,
            program: w.program,
            skills: w.skills,
            knownSoftware: w.knownSoftware,
            languages: w.languages,
            languageOther: w.languageOther,
            experiencePlaces: w.experiencePlaces,
            yearsExperience: w.yearsExperience,
            monthsExperience: w.monthsExperience,
            workType: w.workType,
            availabilityDays: w.availabilityDays,
            availabilityTimes: w.availabilityTimes,
            travelDistanceKm: w.travelDistanceKm,
            addressLine1: w.addressLine1,
            city: w.city,
            postalCode: w.postalCode,
            smsConsent: w.smsConsent,
            emailConsent: w.emailConsent,
            referralCode: w.referralCode,
          }}
          declarations={((data.worker as any).legalDeclarations as Array<{ questionKey: string; answer: boolean }>) ?? []}
          credentials={((data.worker as any).credentials as Array<{ id: string; type: string; fileName: string; status: string; rejectionReason?: string | null }>) ?? []}
          percentComplete={pct}
          onBack={goBack}
          onComplete={goNext}
          onGoToStep={goToStep}
        />
      );

    default:
      return null;
  }
}
