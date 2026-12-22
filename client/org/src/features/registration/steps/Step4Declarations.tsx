import { useState } from "react";
import { StepLayout } from "../StepLayout";
import { LEGAL_QUESTIONS } from "../constants";
import { useSaveDeclarations } from "../useRegistration";

interface Props {
  workerRole: string;
  percentComplete: number;
  onBack: () => void;
  onComplete: () => void;
}

export function Step4Declarations({ workerRole, percentComplete, onBack, onComplete }: Props) {
  const isLicensed = workerRole === "PHARMACIST" || workerRole === "PHARMACY_TECHNICIAN";
  const questions = LEGAL_QUESTIONS.filter((q) => !q.licensedOnly || isLicensed);

  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const save = useSaveDeclarations();

  function setAnswer(key: string, value: boolean) {
    setAnswers((prev) => ({ ...prev, [key]: value }));
  }

  const allAnswered = questions.every((q) => answers[q.key] !== undefined);

  async function handleContinue() {
    if (!allAnswered) return;
    setError(null);
    try {
      await save.mutateAsync(
        questions.map((q) => ({
          questionKey: q.key,
          questionVersion: q.version,
          questionText: q.text,
          answer: answers[q.key]!,
        })),
      );
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    }
  }

  return (
    <StepLayout
      step={4}
      totalSteps={13}
      percentComplete={percentComplete}
      title="Legal declarations"
      subtitle="Please answer each question honestly"
      onBack={onBack}
      onContinue={handleContinue}
      continueDisabled={!allAnswered}
      loading={save.isPending}
    >
      <div className="space-y-4">
        {questions.map((q) => (
          <div key={q.key} className="rounded-lg border border-slate-200 p-4">
            <p className="mb-3 text-sm font-medium text-brand-navy">{q.text}</p>
            <div className="flex gap-3">
              {(["yes", "no"] as const).map((opt) => {
                const value = opt === "yes";
                const active = answers[q.key] === value;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setAnswer(q.key, value)}
                    className={`flex-1 rounded-lg border px-4 py-2 text-sm font-semibold transition ${
                      active
                        ? value
                          ? "border-green-500 bg-green-50 text-green-700 ring-1 ring-green-500"
                          : "border-red-400 bg-red-50 text-red-700 ring-1 ring-red-400"
                        : "border-slate-200 text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    {opt === "yes" ? "Yes" : "No"}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {error && <p className="mt-3 text-sm font-medium text-red-600">{error}</p>}
    </StepLayout>
  );
}
