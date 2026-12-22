import { useState } from "react";
import { StepLayout } from "../StepLayout";
import { TapBubble } from "../TapBubble";
import { DAYS, TIME_SLOTS, TRAVEL_DISTANCES } from "../constants";
import { useSaveStep, useSkipStep } from "../useRegistration";

interface Props {
  initialData: {
    availabilityDays: string[];
    availabilityTimes: string[];
    travelDistanceKm: number | null;
  };
  percentComplete: number;
  onBack: () => void;
  onComplete: () => void;
}

export function Step11Availability({ initialData, percentComplete, onBack, onComplete }: Props) {
  const [days, setDays] = useState<string[]>(initialData.availabilityDays);
  const [times, setTimes] = useState<string[]>(initialData.availabilityTimes);
  const [distance, setDistance] = useState<string[]>(
    initialData.travelDistanceKm ? [String(initialData.travelDistanceKm)] : [],
  );

  const save = useSaveStep();
  const skip = useSkipStep();

  async function handleSkip() {
    await skip.mutateAsync(11);
    onComplete();
  }

  async function handleContinue() {
    await save.mutateAsync({
      step: 11,
      data: {
        availabilityDays: days,
        availabilityTimes: times,
        travelDistanceKm: distance.length > 0 ? Number(distance[0]) : null,
      },
    });
    onComplete();
  }

  return (
    <StepLayout
      step={11}
      totalSteps={13}
      percentComplete={percentComplete}
      title="Availability & travel"
      subtitle="When and how far can you work?"
      onBack={onBack}
      onContinue={handleContinue}
      onSkip={handleSkip}
      loading={save.isPending || skip.isPending}
    >
      <div className="space-y-6">
        <div>
          <h3 className="mb-2 text-sm font-semibold text-brand-navy">Days available</h3>
          <TapBubble options={DAYS} selected={days} onChange={setDays} multi columns={4} />
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold text-brand-navy">Time of day</h3>
          <TapBubble options={TIME_SLOTS} selected={times} onChange={setTimes} multi columns={2} />
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold text-brand-navy">How far will you travel?</h3>
          <TapBubble options={TRAVEL_DISTANCES} selected={distance} onChange={setDistance} columns={3} />
        </div>
      </div>
    </StepLayout>
  );
}
