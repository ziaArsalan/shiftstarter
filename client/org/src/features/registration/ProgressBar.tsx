interface ProgressBarProps {
  currentStep: number;
  totalSteps: number;
  percentComplete: number;
}

export function ProgressBar({ currentStep, totalSteps, percentComplete }: ProgressBarProps) {
  return (
    <div className="mb-6">
      <div className="mb-1 flex items-center justify-between text-sm text-slate-600">
        <span>Step {currentStep} of {totalSteps}</span>
        <span className="font-semibold text-brand-navy">{percentComplete}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full bg-brand-blue transition-all duration-500 ease-out"
          style={{ width: `${percentComplete}%` }}
        />
      </div>
    </div>
  );
}
