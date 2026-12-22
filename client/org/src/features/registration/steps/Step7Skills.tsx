import { useState } from "react";
import { StepLayout } from "../StepLayout";
import { TapBubble } from "../TapBubble";
import { SKILLS } from "../constants";
import { useSaveStep, useSkipStep } from "../useRegistration";

interface Props {
  initialSkills: string[];
  percentComplete: number;
  onBack: () => void;
  onComplete: () => void;
}

export function Step7Skills({ initialSkills, percentComplete, onBack, onComplete }: Props) {
  const [selected, setSelected] = useState<string[]>(initialSkills);
  const save = useSaveStep();
  const skip = useSkipStep();

  async function handleContinue() {
    await save.mutateAsync({ step: 7, data: { skills: selected } });
    onComplete();
  }

  async function handleSkip() {
    await skip.mutateAsync(7);
    onComplete();
  }

  return (
    <StepLayout
      step={7}
      totalSteps={13}
      percentComplete={percentComplete}
      title="Your skills"
      subtitle="Select all that apply"
      onBack={onBack}
      onContinue={handleContinue}
      onSkip={handleSkip}
      loading={save.isPending || skip.isPending}
    >
      <TapBubble options={SKILLS} selected={selected} onChange={setSelected} multi searchable searchPlaceholder="Search skills..." columns={2} />
    </StepLayout>
  );
}
