import { useState, type ReactNode } from "react";
import { ApiError } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { TOTAL_STEPS } from "./constants";
import { ProgressBar } from "./ProgressBar";

interface StepLayoutProps {
  step: number;
  percentComplete: number;
  title: string;
  subtitle?: string;
  children: ReactNode;
  onBack?: () => void;
  /** May return a promise: if it fails, the reason is shown above the buttons. */
  onContinue?: () => void | Promise<void>;
  onSkip?: () => void | Promise<void>;
  continueLabel?: string;
  continueDisabled?: boolean;
  loading?: boolean;
}

export function StepLayout({
  step,
  percentComplete,
  title,
  subtitle,
  children,
  onBack,
  onContinue,
  onSkip,
  continueLabel = "Continue",
  continueDisabled = false,
  loading = false,
}: StepLayoutProps) {
  const [failure, setFailure] = useState<{ message: string; details: string[] } | null>(null);

  async function run(action: () => void | Promise<void>) {
    setFailure(null);
    try {
      await action();
    } catch (err) {
      setFailure(
        err instanceof ApiError
          ? { message: err.message, details: err.details.map((d) => d.message) }
          : { message: "Could not save. Check your connection and try again.", details: [] },
      );
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col px-4 py-6">
      <ProgressBar currentStep={step} totalSteps={TOTAL_STEPS} percentComplete={percentComplete} />

      <div className="flex-1">
        <h1 className="mb-1 text-2xl font-bold text-brand-navy">{title}</h1>
        {subtitle && <p className="mb-6 text-sm text-slate-600">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </div>

      {failure && (
        <div role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <p className="font-medium">{failure.message}</p>
          {failure.details.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {failure.details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="mt-8 flex items-center gap-3">
        {onBack && (
          <Button variant="ghost" onClick={onBack} disabled={loading}>
            Back
          </Button>
        )}
        <div className="flex-1" />
        {onSkip && (
          <Button variant="ghost" onClick={() => void run(onSkip)} disabled={loading}>
            Skip
          </Button>
        )}
        {onContinue && (
          <Button onClick={() => void run(onContinue)} disabled={continueDisabled || loading} loading={loading}>
            {continueLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
