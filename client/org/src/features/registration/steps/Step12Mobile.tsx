import { useState } from "react";
import { StepLayout } from "../StepLayout";
import { Input } from "@shared/components/Input";
import { ConsentBoxes, useConsentWording } from "../../consent/ConsentBoxes";
import { useSaveStep } from "../useRegistration";

interface Props {
  initialData: {
    phone: string;
    smsConsent: boolean;
    emailConsent: boolean;
  };
  percentComplete: number;
  onBack: () => void;
  onComplete: () => void;
}

export function Step12Mobile({ initialData, percentComplete, onBack, onComplete }: Props) {
  const [phone, setPhone] = useState(initialData.phone);
  const [smsConsent, setSmsConsent] = useState(initialData.smsConsent);
  const [emailConsent, setEmailConsent] = useState(initialData.emailConsent);

  const { data: wording } = useConsentWording();
  const save = useSaveStep();

  function formatPhone(value: string) {
    const digits = value.replace(/\D/g, "").slice(0, 10);
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }

  function handlePhoneChange(e: React.ChangeEvent<HTMLInputElement>) {
    setPhone(formatPhone(e.target.value));
  }

  const rawDigits = phone.replace(/\D/g, "");
  const isValid = rawDigits.length === 10;

  async function handleContinue() {
    if (!isValid) return;
    await save.mutateAsync({
      step: 12,
      data: {
        phone: `+1${rawDigits}`,
        smsConsent,
        emailConsent,
        consentVersion: wording?.version,
      },
    });
    onComplete();
  }

  return (
    <StepLayout
      step={12}
      totalSteps={13}
      percentComplete={percentComplete}
      title="Mobile number"
      subtitle="We'll use this to reach you about shifts."
      onBack={onBack}
      onContinue={handleContinue}
      continueDisabled={!isValid}
      loading={save.isPending}
    >
      <div className="space-y-6">
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">
            Canadian mobile number
          </label>
          <div className="flex items-center gap-2">
            <span className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-500">
              +1
            </span>
            <Input
              type="tel"
              value={phone}
              onChange={handlePhoneChange}
              placeholder="(416) 555-0123"
              autoComplete="tel-national"
            />
          </div>
        </div>

        <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
          <ConsentBoxes
            sms={smsConsent}
            email={emailConsent}
            onChange={(channel, value) => (channel === "smsConsent" ? setSmsConsent(value) : setEmailConsent(value))}
          />
        </div>
      </div>
    </StepLayout>
  );
}
