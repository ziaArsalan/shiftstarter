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
  const questions = LEGAL_QUESTIONS.filter(
    (q) => !q.roles || q.roles.includes(workerRole),
  );

  const [answers, setAnswers] = useState<Record<string, boolean | null>>({});
  const [error, setError] = useState<string | null>(null);
  const save = useSaveDeclarations();

  function setAnswer(key: string, value: boolean) {
    setAnswers((prev) => ({ ...prev, [key]: value }));
  }

  const unanswered = questions.filter((q) => answers[q.key] == null);
  const allAnswered = unanswered.length === 0;

  async function handleContinue() {
    if (!allAnswered) {
      setError("Please answer each question to continue.");
      return;
    }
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
      title="A few legal questions"
      subtitle="Pharmacies need to know you can legally work a shift — some answers just mean our team reviews your registration before you can apply."
      onBack={onBack}
      onContinue={handleContinue}
      continueDisabled={false}
      loading={save.isPending}
    >
      <div className="space-y-4">
        {questions.map((q) => {
          const val = answers[q.key];
          const isUnanswered = val == null && error;
          return (
            <div
              key={q.key}
              className={`rounded-lg border p-4 ${isUnanswered ? "border-red-300 bg-red-50" : "border-slate-200"}`}
            >
              <p className="mb-3 text-sm font-medium text-brand-navy">{q.text}</p>
              <div className="flex gap-3">
                {([true, false] as const).map((value) => {
                  const active = val === value;
                  return (
                    <button
                      key={String(value)}
                      type="button"
                      onClick={() => setAnswer(q.key, value)}
                      aria-pressed={active}
                      className={`flex-1 rounded-lg border px-4 py-2.5 text-sm font-semibold transition ${
                        active
                          ? value
                            ? "border-green-500 bg-green-50 text-green-700 ring-1 ring-green-500"
                            : "border-red-400 bg-red-50 text-red-700 ring-1 ring-red-400"
                          : "border-slate-200 text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      {active && (value ? "✓ " : "")}
                      {value ? "Yes" : "No"}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-slate-500">
        By tapping Continue, I confirm these answers are true.
      </p>
      {error && <p className="mt-3 text-sm font-medium text-red-600">{error}</p>}
    </StepLayout>
  );
}
