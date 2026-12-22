import { useState } from "react";
import { StepLayout } from "../StepLayout";
import { useSendOtp, useVerifyOtp } from "../useRegistration";

interface Props {
  email: string;
  percentComplete: number;
  onComplete: () => void;
}

export function Step1EmailOtp({ email, percentComplete, onComplete }: Props) {
  const [code, setCode] = useState(["", "", "", "", "", ""]);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);

  const sendOtp = useSendOtp();
  const verifyOtp = useVerifyOtp();

  async function handleSend() {
    setError(null);
    try {
      const res = await sendOtp.mutateAsync(email);
      setSent(true);
      if (res.devCode) setDevCode(res.devCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send code");
    }
  }

  async function handleVerify() {
    const fullCode = code.join("");
    if (fullCode.length !== 6) return;
    setError(null);
    try {
      await verifyOtp.mutateAsync(fullCode);
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    }
  }

  function handleDigit(index: number, value: string) {
    if (!/^\d?$/.test(value)) return;
    const next = [...code];
    next[index] = value;
    setCode(next);
    if (value && index < 5) {
      const el = document.getElementById(`otp-${index + 1}`);
      el?.focus();
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent) {
    if (e.key === "Backspace" && !code[index] && index > 0) {
      const el = document.getElementById(`otp-${index - 1}`);
      el?.focus();
    }
  }

  return (
    <StepLayout
      step={1}
      totalSteps={13}
      percentComplete={percentComplete}
      title="Verify your email"
      subtitle={`We'll send a 6-digit code to ${email}`}
      onContinue={sent ? handleVerify : handleSend}
      continueLabel={sent ? "Verify" : "Send code"}
      continueDisabled={sent && code.join("").length !== 6}
      loading={sendOtp.isPending || verifyOtp.isPending}
    >
      {!sent ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-center">
          <p className="text-sm text-slate-600">
            Tap &ldquo;Send code&rdquo; and we&apos;ll email a 6-digit verification code to:
          </p>
          <p className="mt-1 font-semibold text-brand-navy">{email}</p>
        </div>
      ) : (
        <div>
          <div className="flex justify-center gap-2">
            {code.map((digit, i) => (
              <input
                key={i}
                id={`otp-${i}`}
                type="text"
                inputMode="numeric"
                maxLength={1}
                value={digit}
                onChange={(e) => handleDigit(i, e.target.value)}
                onKeyDown={(e) => handleKeyDown(i, e)}
                className="h-12 w-12 rounded-lg border border-slate-300 text-center text-xl font-bold text-brand-navy focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
              />
            ))}
          </div>
          {devCode && (
            <p className="mt-3 text-center text-xs text-slate-400">Dev code: {devCode}</p>
          )}
          <button
            type="button"
            onClick={handleSend}
            className="mt-4 block w-full text-center text-sm text-brand-blue hover:underline"
            disabled={sendOtp.isPending}
          >
            Resend code
          </button>
        </div>
      )}
      {error && (
        <p className="mt-3 text-center text-sm font-medium text-red-600">{error}</p>
      )}
    </StepLayout>
  );
}
