import { useState, useRef, useEffect } from "react";
import { api } from "@shared/lib/api";

interface Prediction {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
}

interface PlaceDetail {
  formattedAddress: string;
  addressLine1: string;
  city: string;
  province: string;
  postalCode: string;
  country: string;
  latitude: number | null;
  longitude: number | null;
}

interface Props {
  onSelect: (place: PlaceDetail) => void;
  placeholder?: string;
  initialValue?: string;
}

export function PlacesAutocomplete({ onSelect, placeholder = "Start typing your address…", initialValue = "" }: Props) {
  const [input, setInput] = useState(initialValue);
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fallback, setFallback] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function handleChange(value: string) {
    setInput(value);
    if (timer.current) clearTimeout(timer.current);

    if (value.trim().length < 3) {
      setPredictions([]);
      setOpen(false);
      return;
    }

    timer.current = setTimeout(async () => {
      try {
        setLoading(true);
        const data = await api<{ predictions: Prediction[] }>(`/places/autocomplete?input=${encodeURIComponent(value)}`);
        setPredictions(data.predictions);
        setOpen(data.predictions.length > 0);
        setFallback(false);
      } catch {
        setFallback(true);
        setPredictions([]);
        setOpen(false);
      } finally {
        setLoading(false);
      }
    }, 300);
  }

  async function handleSelect(prediction: Prediction) {
    setInput(prediction.description);
    setOpen(false);
    setPredictions([]);

    try {
      const detail = await api<PlaceDetail>(`/places/details?place_id=${encodeURIComponent(prediction.placeId)}`);
      onSelect(detail);
    } catch {
      onSelect({
        formattedAddress: prediction.description,
        addressLine1: prediction.mainText,
        city: "",
        province: "",
        postalCode: "",
        country: "CA",
        latitude: null,
        longitude: null,
      });
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={input}
        onChange={(e) => handleChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
        aria-label="Address search"
        aria-expanded={open}
        role="combobox"
        aria-autocomplete="list"
      />
      {loading && (
        <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-brand-blue" />
        </div>
      )}
      {open && predictions.length > 0 && (
        <ul
          className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg"
          role="listbox"
        >
          {predictions.map((p) => (
            <li
              key={p.placeId}
              className="cursor-pointer px-3 py-2.5 text-sm hover:bg-brand-azure/10"
              role="option"
              aria-selected={false}
              onClick={() => handleSelect(p)}
            >
              <span className="font-medium text-brand-navy">{p.mainText}</span>
              <span className="ml-1 text-slate-500">{p.secondaryText}</span>
            </li>
          ))}
        </ul>
      )}
      {fallback && (
        <p className="mt-1 text-xs text-slate-400">Address search is unavailable — type your address manually below.</p>
      )}
    </div>
  );
}
