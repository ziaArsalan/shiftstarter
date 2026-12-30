import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@shared/components/Button";
import { useAuth } from "@shared/features/auth/AuthContext";
import { StepLayout } from "../StepLayout";
import { useSendOtp, useVerifyOtp } from "../useRegistration";

interface Props {
  email: string;
  percentComplete: number;
  onComplete: () => void;
}

const RESEND_COOLDOWN = 60;

export function Step1EmailOtp({ email, percentComplete, onComplete }: Props) {
  const [code, setCode] = useState(["", "", "", "", "", ""]);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const { signOut } = useAuth();
  const [leaving, setLeaving] = useState(false);
  const sendOtp = useSendOtp();
  const verifyOtp = useVerifyOtp();

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function handleSend() {
    setError(null);
    try {
      const res = await sendOtp.mutateAsync(email);
      setSent(true);
      setCooldown(RESEND_COOLDOWN);
      if (res.devCode) setDevCode(res.devCode);
      setTimeout(() => inputRefs.current[0]?.focus(), 100);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send code");
    }
  }

  const handleVerify = useCallback(async (digits: string[]) => {
    const fullCode = digits.join("");
    if (fullCode.length !== 6) return;
    setError(null);
    try {
      await verifyOtp.mutateAsync(fullCode);
      onComplete();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Verification failed";
      if (msg.toLowerCase().includes("expired")) {
        setError("That code has expired — tap Resend for a new one.");
      } else if (msg.toLowerCase().includes("incorrect") || msg.toLowerCase().includes("not right")) {
        setError("That code is not right — check and try again.");
      } else if (msg.toLowerCase().includes("too many") || msg.toLowerCase().includes("attempts")) {
        setError("Too many tries — tap Resend for a new code.");
      } else {
        setError(msg);
      }
      setCode(["", "", "", "", "", ""]);
      inputRefs.current[0]?.focus();
    }
  }, [verifyOtp, onComplete]);

  /** Nothing is saved before the email is proven, so a mistyped address means a new sign-up. */
  async function startOver() {
    setLeaving(true);
    try {
      await signOut();
    } finally {
      // A full load, so nothing from the old account stays in memory.
      window.location.replace("/register?intent=worker");
    }
  }

  function handleDigit(index: number, value: string) {
    if (!/^\d?$/.test(value)) return;
    const next = [...code];
    next[index] = value;
    setCode(next);
    if (value && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
    if (value && index === 5) {
      handleVerify(next);
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent) {
    if (e.key === "Backspace" && !code[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    const next = ["", "", "", "", "", ""];
    for (let i = 0; i < pasted.length; i++) next[i] = pasted[i];
    setCode(next);
    if (pasted.length === 6) {
      handleVerify(next);
    } else {
      inputRefs.current[pasted.length]?.focus();
    }
  }

  return (
    <StepLayout
      step={1}
      percentComplete={percentComplete}
      title="Check your email"
      subtitle={`We sent a 6-digit code to ${email}. Enter it to continue.`}
      onContinue={sent ? () => handleVerify(code) : handleSend}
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
          <div className="flex justify-center gap-2" onPaste={handlePaste}>
            {code.map((digit, i) => (
              <input
                key={i}
                ref={(el) => { inputRefs.current[i] = el; }}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={1}
                value={digit}
                onChange={(e) => handleDigit(i, e.target.value)}
                onKeyDown={(e) => handleKeyDown(i, e)}
                aria-label={`Digit ${i + 1}`}
                className="h-14 w-12 rounded-lg border-2 border-slate-300 text-center text-2xl font-bold text-brand-navy focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-azure"
              />
            ))}
          </div>
          {devCode && (
            <p className="mt-3 text-center text-xs text-slate-400">Dev code: {devCode}</p>
          )}
          <button
            type="button"
            onClick={handleSend}
            className="mt-4 block w-full text-center text-sm text-brand-blue hover:underline disabled:text-slate-400 disabled:no-underline"
            disabled={sendOtp.isPending || cooldown > 0}
          >
            {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
          </button>
        </div>
      )}
      {error && (
        <p className="mt-3 text-center text-sm font-medium text-red-600">{error}</p>
      )}
      <p className="mt-6 text-center text-sm text-slate-600">
        Wrong email?{" "}
        <Button type="button" variant="ghost" className="px-1 py-0" onClick={() => void startOver()} loading={leaving}>
          Start over
        </Button>
      </p>
    </StepLayout>
  );
}
