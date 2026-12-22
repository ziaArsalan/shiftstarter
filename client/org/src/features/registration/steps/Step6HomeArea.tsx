import { useState, useMemo } from "react";
import { StepLayout } from "../StepLayout";
import { CANADIAN_CITIES } from "../constants";
import { useSaveStep } from "../useRegistration";

interface Props {
  initialData: {
    addressLine1: string | null;
    city: string | null;
    postalCode: string | null;
  };
  percentComplete: number;
  onBack: () => void;
  onComplete: () => void;
}

export function Step6HomeArea({ initialData, percentComplete, onBack, onComplete }: Props) {
  const [address, setAddress] = useState(initialData.addressLine1 ?? "");
  const [city, setCity] = useState(initialData.city ?? "");
  const [postalCode, setPostalCode] = useState(initialData.postalCode ?? "");

  const [showSuggestions, setShowSuggestions] = useState(false);

  const citySuggestions = useMemo(() => {
    if (city.length < 2) return [];
    const q = city.toLowerCase();
    return CANADIAN_CITIES.filter((c) => c.toLowerCase().includes(q)).slice(0, 8);
  }, [city]);

  const save = useSaveStep();
  const canContinue = city.trim().length > 0 || address.trim().length > 0;

  async function handleContinue() {
    await save.mutateAsync({
      step: 6,
      data: {
        addressLine1: address.trim() || undefined,
        city: city.trim() || undefined,
        postalCode: postalCode.trim() || undefined,
        country: "CA",
      },
    });
    onComplete();
  }

  return (
    <StepLayout
      step={6}
      totalSteps={13}
      percentComplete={percentComplete}
      title="Home area"
      subtitle="Enter your city or postal code so we can find shifts near you"
      onBack={onBack}
      onContinue={handleContinue}
      continueDisabled={!canContinue}
      loading={save.isPending}
    >
      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Street address <span className="text-slate-400">(optional)</span>
          </label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="123 Main St"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="relative">
            <label className="mb-1 block text-sm font-medium text-slate-700">City</label>
            <input
              type="text"
              value={city}
              onChange={(e) => { setCity(e.target.value); setShowSuggestions(true); }}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
              placeholder="Toronto"
              autoComplete="off"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
            />
            {showSuggestions && citySuggestions.length > 0 && (
              <ul className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                {citySuggestions.map((c) => (
                  <li
                    key={c}
                    onMouseDown={() => { setCity(c); setShowSuggestions(false); }}
                    className="cursor-pointer px-3 py-2 text-sm hover:bg-brand-azure/10"
                  >
                    {c}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Postal code</label>
            <input
              type="text"
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              placeholder="M5V 1A1"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
            />
          </div>
        </div>
      </div>
    </StepLayout>
  );
}
