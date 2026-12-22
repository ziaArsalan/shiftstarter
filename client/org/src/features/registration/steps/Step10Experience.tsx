import { useState } from "react";
import { StepLayout } from "../StepLayout";
import { TapBubble } from "../TapBubble";
import { EXPERIENCE_PLACES, WORK_TYPES } from "../constants";
import { useSaveStep } from "../useRegistration";

interface Props {
  initialData: {
    experiencePlaces: string[];
    yearsExperience: number | null;
    monthsExperience: number | null;
    workType: string[];
  };
  percentComplete: number;
  onBack: () => void;
  onComplete: () => void;
}

export function Step10Experience({ initialData, percentComplete, onBack, onComplete }: Props) {
  const [places, setPlaces] = useState<string[]>(initialData.experiencePlaces);
  const [years, setYears] = useState(initialData.yearsExperience?.toString() ?? "");
  const [months, setMonths] = useState(initialData.monthsExperience?.toString() ?? "");
  const [workType, setWorkType] = useState<string[]>(initialData.workType);

  const save = useSaveStep();

  async function handleContinue() {
    await save.mutateAsync({
      step: 10,
      data: {
        experiencePlaces: places,
        yearsExperience: years.trim() ? Number(years) : null,
        monthsExperience: months.trim() ? Number(months) : null,
        workType,
      },
    });
    onComplete();
  }

  return (
    <StepLayout
      step={10}
      totalSteps={13}
      percentComplete={percentComplete}
      title="Your experience"
      subtitle="Where have you worked and what are you looking for?"
      onBack={onBack}
      onContinue={handleContinue}
      loading={save.isPending}
    >
      <div className="space-y-6">
        <div>
          <h3 className="mb-2 text-sm font-semibold text-brand-navy">Where have you worked?</h3>
          <TapBubble options={EXPERIENCE_PLACES} selected={places} onChange={setPlaces} multi columns={2} />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Years</label>
            <input
              type="number"
              min={0}
              max={80}
              value={years}
              onChange={(e) => setYears(e.target.value)}
              placeholder="0"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Months</label>
            <input
              type="number"
              min={0}
              max={11}
              value={months}
              onChange={(e) => setMonths(e.target.value)}
              placeholder="0"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
            />
          </div>
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold text-brand-navy">What type of work?</h3>
          <TapBubble options={WORK_TYPES} selected={workType} onChange={setWorkType} multi columns={2} />
        </div>
      </div>
    </StepLayout>
  );
}
