import { useState } from "react";
import { StepLayout } from "../StepLayout";
import { ROLES } from "../constants";
import { useSaveStep } from "../useRegistration";

interface Props {
  initialRole: string | null;
  initialReferralCode: string | null;
  percentComplete: number;
  onBack: () => void;
  onComplete: () => void;
}

export function Step3Role({ initialRole, initialReferralCode, percentComplete, onBack, onComplete }: Props) {
  const [selected, setSelected] = useState<string | null>(initialRole);
  const [referralCode, setReferralCode] = useState(initialReferralCode ?? "");
  const save = useSaveStep();

  async function handleContinue() {
    if (!selected) return;
    await save.mutateAsync({
      step: 3,
      data: {
        workerRole: selected,
        ...(referralCode.trim() ? { referralCode: referralCode.trim() } : {}),
      },
    });
    onComplete();
  }

  return (
    <StepLayout
      step={3}
      totalSteps={13}
      percentComplete={percentComplete}
      title="What's your role?"
      subtitle="Select the role that best describes you"
      onBack={onBack}
      onContinue={handleContinue}
      continueDisabled={!selected}
      loading={save.isPending}
    >
      <div className="space-y-3">
        {ROLES.map((role) => (
          <button
            key={role.id}
            type="button"
            onClick={() => setSelected(role.id)}
            className={`w-full rounded-lg border p-4 text-left transition ${
              selected === role.id
                ? "border-brand-blue bg-brand-blue/10 ring-1 ring-brand-blue"
                : "border-slate-200 bg-white hover:border-brand-azure"
            }`}
          >
            <p className="font-semibold text-brand-navy">{role.label}</p>
            <p className="mt-0.5 text-sm text-slate-600">{role.description}</p>
          </button>
        ))}
      </div>
      <div className="mt-6">
        <label className="mb-1 block text-sm font-medium text-slate-700">
          Referral code <span className="text-slate-400">(optional)</span>
        </label>
        <input
          type="text"
          value={referralCode}
          onChange={(e) => setReferralCode(e.target.value)}
          placeholder="Enter a referral code"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
        />
      </div>
    </StepLayout>
  );
}
