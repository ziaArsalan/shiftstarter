import { useState, useMemo } from "react";
import { StepLayout } from "../StepLayout";
import { PlacesAutocomplete } from "../PlacesAutocomplete";
import { CANADIAN_CITIES } from "../constants";
import { useSaveStep } from "../useRegistration";
import { isPostalCode, POSTAL_CODE_ERROR } from "@shared/lib/postalCode";

interface Props {
  initialData: {
    addressLine1: string | null;
    city: string | null;
    postalCode: string | null;
    state: string | null;
    latitude: number | null;
    longitude: number | null;
  };
  percentComplete: number;
  onBack: () => void;
  onComplete: () => void;
}

export function Step6HomeArea({ initialData, percentComplete, onBack, onComplete }: Props) {
  const [address, setAddress] = useState(initialData.addressLine1 ?? "");
  const [city, setCity] = useState(initialData.city ?? "");
  const [province, setProvince] = useState(initialData.state ?? "");
  const [postalCode, setPostalCode] = useState(initialData.postalCode ?? "");
  const [lat, setLat] = useState<number | null>(initialData.latitude ?? null);
  const [lng, setLng] = useState<number | null>(initialData.longitude ?? null);
  const [showManual, setShowManual] = useState(false);
  const [showCitySuggestions, setShowCitySuggestions] = useState(false);

  const citySuggestions = useMemo(() => {
    if (city.length < 2) return [];
    const q = city.toLowerCase();
    return CANADIAN_CITIES.filter((c) => c.toLowerCase().includes(q)).slice(0, 8);
  }, [city]);

  const save = useSaveStep();
  const [checked, setChecked] = useState(false);
  const badPostalCode = postalCode.trim() !== "" && !isPostalCode(postalCode);
  const postalError = checked && badPostalCode ? POSTAL_CODE_ERROR : null;
  const canContinue = city.trim().length > 0 || address.trim().length > 0;

  async function handleContinue() {
    setChecked(true);
    if (badPostalCode) {
      setShowManual(true);
      return;
    }
    await save.mutateAsync({
      step: 6,
      data: {
        addressLine1: address.trim() || undefined,
        city: city.trim() || undefined,
        state: province.trim() || undefined,
        postalCode: postalCode.trim(),
        country: "CA",
        latitude: lat,
        longitude: lng,
      },
    });
    onComplete();
  }

  return (
    <StepLayout
      step={6}
      percentComplete={percentComplete}
      title="Home area"
      subtitle="Start typing and pick your address, or enter it manually"
      onBack={onBack}
      onContinue={handleContinue}
      continueDisabled={!canContinue}
      loading={save.isPending}
    >
      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Search your address</label>
          <PlacesAutocomplete
            initialValue={address}
            placeholder="Start typing your address…"
            onSelect={(place) => {
              setAddress(place.addressLine1);
              setCity(place.city);
              setProvince(place.province);
              setPostalCode(place.postalCode);
              setLat(place.latitude);
              setLng(place.longitude);
              setShowManual(true);
            }}
          />
          {!showManual && (
            <button
              type="button"
              onClick={() => setShowManual(true)}
              className="mt-2 text-sm text-brand-blue underline"
            >
              Or enter address manually
            </button>
          )}
        </div>

        {showManual && (
          <>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Street address <span className="text-slate-400">(optional)</span>
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="123 Main St"
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="relative">
                <label className="mb-1 block text-sm font-medium text-slate-700">City</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => { setCity(e.target.value); setShowCitySuggestions(true); }}
                  onFocus={() => setShowCitySuggestions(true)}
                  onBlur={() => setTimeout(() => setShowCitySuggestions(false), 150)}
                  placeholder="Toronto"
                  autoComplete="off"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
                />
                {showCitySuggestions && citySuggestions.length > 0 && (
                  <ul className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                    {citySuggestions.map((c) => (
                      <li
                        key={c}
                        onMouseDown={() => { setCity(c); setShowCitySuggestions(false); }}
                        className="cursor-pointer px-3 py-2.5 text-sm hover:bg-brand-azure/10"
                      >
                        {c}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <label htmlFor="postal-code" className="mb-1 block text-sm font-medium text-slate-700">Postal code</label>
                <input
                  id="postal-code"
                  type="text"
                  value={postalCode}
                  onChange={(e) => {
                    setPostalCode(e.target.value);
                    // The saved map point belongs to the old address.
                    setLat(null);
                    setLng(null);
                  }}
                  onBlur={() => setChecked(true)}
                  placeholder="M5V 1A1"
                  autoCapitalize="characters"
                  aria-invalid={postalError ? true : undefined}
                  aria-describedby={postalError ? "postal-code-error" : undefined}
                  className={`w-full rounded-lg border px-3 py-2.5 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure ${postalError ? "border-red-400" : "border-slate-300"}`}
                />
                {postalError && (
                  <p id="postal-code-error" role="alert" className="mt-1 text-xs font-medium text-red-600">{postalError}</p>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </StepLayout>
  );
}
