import { useState } from "react";
import { StepLayout } from "../StepLayout";
import { TapBubble } from "../TapBubble";
import { PROVINCES } from "../constants";
import { useSaveStep } from "../useRegistration";

interface Props {
  initialProvince: string | null;
  percentComplete: number;
  onBack: () => void;
  onComplete: () => void;
}

export function Step2Province({ initialProvince, percentComplete, onBack, onComplete }: Props) {
  const [selected, setSelected] = useState<string[]>(initialProvince ? [initialProvince] : []);
  const save = useSaveStep();

  async function handleContinue() {
    if (selected.length === 0) return;
    await save.mutateAsync({ step: 2, data: { province: selected[0] } });
    onComplete();
  }

  return (
    <StepLayout
      step={2}
      totalSteps={13}
      percentComplete={percentComplete}
      title="Where are you located?"
      subtitle="Select your province or territory"
      onBack={onBack}
      onContinue={handleContinue}
      continueDisabled={selected.length === 0}
      loading={save.isPending}
    >
      <TapBubble options={PROVINCES} selected={selected} onChange={setSelected} columns={3} />
    </StepLayout>
  );
}
