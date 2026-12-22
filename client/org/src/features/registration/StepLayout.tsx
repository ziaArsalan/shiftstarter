import type { ReactNode } from "react";
import { Button } from "@shared/components/Button";
import { ProgressBar } from "./ProgressBar";

interface StepLayoutProps {
  step: number;
  totalSteps: number;
  percentComplete: number;
  title: string;
  subtitle?: string;
  children: ReactNode;
  onBack?: () => void;
  onContinue?: () => void;
  onSkip?: () => void;
  continueLabel?: string;
  continueDisabled?: boolean;
  loading?: boolean;
}

export function StepLayout({
  step,
  totalSteps,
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
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col px-4 py-6">
      <ProgressBar currentStep={step} totalSteps={totalSteps} percentComplete={percentComplete} />

      <div className="flex-1">
        <h1 className="mb-1 text-2xl font-bold text-brand-navy">{title}</h1>
        {subtitle && <p className="mb-6 text-sm text-slate-600">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </div>

      <div className="mt-8 flex items-center gap-3">
        {onBack && (
          <Button variant="ghost" onClick={onBack} disabled={loading}>
            Back
          </Button>
        )}
        <div className="flex-1" />
        {onSkip && (
          <Button variant="ghost" onClick={onSkip} disabled={loading}>
            Skip
          </Button>
        )}
        {onContinue && (
          <Button onClick={onContinue} disabled={continueDisabled || loading} loading={loading}>
            {continueLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
