import { useState } from "react";
import { FormField } from "@shared/components/FormField";
import { Select } from "@shared/components/Input";
import { StepLayout } from "../StepLayout";
import { TapBubble } from "../TapBubble";
import { EXPERIENCE_PLACES, MAX_EXPERIENCE_YEARS, WORK_TYPES } from "../constants";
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

const NO_EXPERIENCE = "STILL_IN_SCHOOL";
const countTo = (max: number) => Array.from({ length: max + 1 }, (_, n) => n);

export function Step10Experience({ initialData, percentComplete, onBack, onComplete }: Props) {
  const [places, setPlaces] = useState<string[]>(initialData.experiencePlaces);
  const [years, setYears] = useState(initialData.yearsExperience ?? 0);
  const [months, setMonths] = useState(initialData.monthsExperience ?? 0);
  const [workType, setWorkType] = useState<string[]>(initialData.workType);

  const save = useSaveStep();

  // "Still in school / no experience" and real workplaces rule each other out.
  function changePlaces(next: string[]) {
    const added = next.find((id) => !places.includes(id));
    if (added === NO_EXPERIENCE) setPlaces([NO_EXPERIENCE]);
    else setPlaces(added ? next.filter((id) => id !== NO_EXPERIENCE) : next);
  }

  async function handleContinue() {
    await save.mutateAsync({
      step: 10,
      data: {
        experiencePlaces: places,
        yearsExperience: years,
        monthsExperience: months,
        workType,
      },
    });
    onComplete();
  }

  return (
    <StepLayout
      step={10}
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
          <TapBubble options={EXPERIENCE_PLACES} selected={places} onChange={changePlaces} multi columns={2} />
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold text-brand-navy">How long in pharmacy?</h3>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Years" htmlFor="exp-years">
              <Select id="exp-years" value={years} onChange={(e) => setYears(Number(e.target.value))}>
                {countTo(Math.max(MAX_EXPERIENCE_YEARS, years)).map((n) => (
                  <option key={n} value={n}>
                    {n === MAX_EXPERIENCE_YEARS ? `${n}+` : n}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Months" htmlFor="exp-months">
              <Select id="exp-months" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
                {countTo(11).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </FormField>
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
