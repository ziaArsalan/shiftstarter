import { useState } from "react";
import { StepLayout } from "../StepLayout";
import { TapBubble } from "../TapBubble";
import { SOFTWARE } from "../constants";
import { useSaveStep, useSkipStep } from "../useRegistration";

interface Props {
  initialSoftware: string[];
  percentComplete: number;
  onBack: () => void;
  onComplete: () => void;
}

export function Step8Software({ initialSoftware, percentComplete, onBack, onComplete }: Props) {
  const [selected, setSelected] = useState<string[]>(initialSoftware);
  const save = useSaveStep();
  const skip = useSkipStep();

  async function handleContinue() {
    await save.mutateAsync({ step: 8, data: { knownSoftware: selected } });
    onComplete();
  }

  async function handleSkip() {
    await skip.mutateAsync(8);
    onComplete();
  }

  return (
    <StepLayout
      step={8}
      totalSteps={13}
      percentComplete={percentComplete}
      title="Software you know"
      subtitle="Select all pharmacy systems you've used"
      onBack={onBack}
      onContinue={handleContinue}
      onSkip={handleSkip}
      loading={save.isPending || skip.isPending}
    >
      <TapBubble options={SOFTWARE} selected={selected} onChange={setSelected} multi searchable searchPlaceholder="Search software..." columns={2} />
    </StepLayout>
  );
}
