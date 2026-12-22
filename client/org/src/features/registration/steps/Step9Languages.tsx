import { useState } from "react";
import { StepLayout } from "../StepLayout";
import { TapBubble } from "../TapBubble";
import { LANGUAGES } from "../constants";
import { useSaveStep, useSkipStep } from "../useRegistration";

interface Props {
  initialLanguages: string[];
  initialOther: string | null;
  percentComplete: number;
  onBack: () => void;
  onComplete: () => void;
}

export function Step9Languages({ initialLanguages, initialOther, percentComplete, onBack, onComplete }: Props) {
  const [selected, setSelected] = useState<string[]>(initialLanguages);
  const [otherText, setOtherText] = useState(initialOther ?? "");
  const save = useSaveStep();
  const skip = useSkipStep();

  async function handleSkip() {
    await skip.mutateAsync(9);
    onComplete();
  }

  async function handleContinue() {
    await save.mutateAsync({
      step: 9,
      data: {
        languages: selected,
        ...(selected.includes("OTHER") && otherText.trim() ? { languageOther: otherText.trim() } : {}),
      },
    });
    onComplete();
  }

  return (
    <StepLayout
      step={9}
      totalSteps={13}
      percentComplete={percentComplete}
      title="Languages"
      subtitle="Select all languages you speak"
      onBack={onBack}
      onContinue={handleContinue}
      onSkip={handleSkip}
      loading={save.isPending || skip.isPending}
    >
      <TapBubble options={LANGUAGES} selected={selected} onChange={setSelected} multi searchable searchPlaceholder="Search languages..." columns={3} />
      {selected.includes("OTHER") && (
        <div className="mt-4">
          <label className="mb-1 block text-sm font-medium text-slate-700">Other language(s)</label>
          <input
            type="text"
            value={otherText}
            onChange={(e) => setOtherText(e.target.value)}
            placeholder="Specify language"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
          />
        </div>
      )}
    </StepLayout>
  );
}
