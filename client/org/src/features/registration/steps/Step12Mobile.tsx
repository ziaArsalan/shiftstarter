import { useState } from "react";
import { StepLayout } from "../StepLayout";
import { Input } from "@shared/components/Input";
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

const CASL_VERSION = "v1-dec2026";

const CASL_SMS_TEXT =
  "I agree to receive text messages from Shift Starter Inc. about shift opportunities, booking confirmations, and account updates. " +
  "Message frequency varies; no more than 10 messages per week. Standard message and data rates may apply. " +
  "Reply STOP to cancel at any time. Reply HELP or contact support@shiftstarter.ca for assistance. " +
  "Shift Starter Inc., Toronto, ON, Canada. " +
  "Consent is not required to register or use the platform.";

const CASL_EMAIL_TEXT =
  "I agree to receive email messages from Shift Starter Inc. about shift opportunities, booking confirmations, and account updates. " +
  "You can unsubscribe at any time by clicking the unsubscribe link in any email or by contacting support@shiftstarter.ca. " +
  "Shift Starter Inc., Toronto, ON, Canada. " +
  "Consent is not required to register or use the platform.";

export function Step12Mobile({ initialData, percentComplete, onBack, onComplete }: Props) {
  const [phone, setPhone] = useState(initialData.phone);
  const [smsConsent, setSmsConsent] = useState(initialData.smsConsent);
  const [emailConsent, setEmailConsent] = useState(initialData.emailConsent);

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
        consentVersion: CASL_VERSION,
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

        <div className="space-y-4 rounded-lg border border-gray-200 bg-gray-50 p-4">
          <h3 className="text-sm font-semibold text-brand-navy">Communication preferences</h3>

          <label className="flex cursor-pointer gap-3">
            <input
              type="checkbox"
              checked={smsConsent}
              onChange={(e) => setSmsConsent(e.target.checked)}
              className="mt-0.5 h-5 w-5 rounded border-gray-300 text-brand-blue focus:ring-brand-blue"
            />
            <div>
              <span className="text-sm font-medium text-gray-900">Text messages (SMS)</span>
              <p className="mt-0.5 text-xs leading-relaxed text-gray-500">{CASL_SMS_TEXT}</p>
            </div>
          </label>

          <label className="flex cursor-pointer gap-3">
            <input
              type="checkbox"
              checked={emailConsent}
              onChange={(e) => setEmailConsent(e.target.checked)}
              className="mt-0.5 h-5 w-5 rounded border-gray-300 text-brand-blue focus:ring-brand-blue"
            />
            <div>
              <span className="text-sm font-medium text-gray-900">Email messages</span>
              <p className="mt-0.5 text-xs leading-relaxed text-gray-500">{CASL_EMAIL_TEXT}</p>
            </div>
          </label>

          <p className="text-xs text-gray-400">
            Both checkboxes are optional. You can change these preferences at any time in your profile settings.
          </p>
        </div>
      </div>
    </StepLayout>
  );
}
