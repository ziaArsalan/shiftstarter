import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { FormField } from "@shared/components/FormField";
import { Input, Select } from "@shared/components/Input";
import { Spinner } from "@shared/components/Spinner";
import { useAuth } from "@shared/features/auth/AuthContext";
import type { PharmacyChain, WorkerRole } from "@shared/lib/types";
import { LIVE_REFRESH_MS, ROLE_OPTIONS, SORT_OPTIONS, type Shift, type ShiftSort } from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { EmptyState, ErrorBanner, PageHeader, ShiftCard } from "../shifts/ShiftBits";
import { SKILLS, SOFTWARE, LANGUAGES } from "../registration/constants";

interface Filters {
  role: WorkerRole | "ALL" | "";
  from: string; // yyyy-mm-dd
  to: string;
  minRate: string;
  city: string;
  chainId: string;
  radiusKm: string;
  fitsMyAvailability: boolean;
  emergency: boolean;
  sort: ShiftSort;
  skills: string[];
  software: string[];
  languages: string[];
}

const EMPTY: Filters = {
  role: "",
  from: "",
  to: "",
  minRate: "",
  city: "",
  chainId: "",
  radiusKm: "",
  fitsMyAvailability: false,
  emergency: false,
  sort: "SOONEST",
  skills: [],
  software: [],
  languages: [],
};

const RADII = ["5", "10", "25", "50", "100", "250"];
const PAGE_SIZE = 20;

function toQuery(f: Filters, page: number): string {
  const p = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (f.role) p.set("role", f.role); // "" = server default (my role)
  if (f.from) p.set("from", new Date(`${f.from}T00:00:00`).toISOString());
  if (f.to) p.set("to", new Date(`${f.to}T23:59:59`).toISOString());
  if (f.minRate) p.set("minRate", f.minRate);
  if (f.city.trim()) p.set("city", f.city.trim());
  if (f.chainId) p.set("chainId", f.chainId);
  if (f.radiusKm) p.set("radiusKm", f.radiusKm);
  if (f.fitsMyAvailability) p.set("fitsMyAvailability", "true");
  if (f.emergency) p.set("emergency", "true");
  p.set("sort", f.sort);
  if (f.skills.length) p.set("skills", f.skills.join(","));
  if (f.software.length) p.set("software", f.software.join(","));
  if (f.languages.length) p.set("languages", f.languages.join(","));
  return p.toString();
}

/** /worker/shifts — marketplace search with filters and radius (from the profile postal code). */
export function ShiftSearchPage() {
  const { me } = useAuth();
  const hasPostal = Boolean(me?.worker?.postalCode);
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(1);

  const chains = useQuery({
    queryKey: ["chains"],
    queryFn: () => api<{ chains: PharmacyChain[] }>("/chains"),
    staleTime: 5 * 60_000,
  });
  const results = useQuery({
    queryKey: ["shift-search", applied, page],
    queryFn: () => api<{ shifts: Shift[]; total: number }>(`/shifts?${toQuery(applied, page)}`),
    refetchInterval: LIVE_REFRESH_MS,
  });

  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setDraft((d) => ({ ...d, [k]: v }));

  function submit(e: FormEvent) {
    e.preventDefault();
    setApplied({ ...draft, sort: applied.sort });
    setPage(1);
  }

  const shifts = results.data?.shifts ?? [];
  const total = results.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <PageHeader title="Find shifts" subtitle="Open shifts you can apply to now." />

      <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Search filters">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <FormField label="Role" htmlFor="f-role">
            <Select id="f-role" value={draft.role} onChange={(e) => set("role", e.target.value as Filters["role"])}>
              <option value="">My role</option>
              <option value="ALL">All roles</option>
              {ROLE_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="From" htmlFor="f-from">
            <Input id="f-from" type="date" value={draft.from} onChange={(e) => set("from", e.target.value)} />
          </FormField>
          <FormField label="To" htmlFor="f-to">
            <Input id="f-to" type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => set("to", e.target.value)} />
          </FormField>
          <FormField label="Minimum rate ($/h)" htmlFor="f-rate">
            <Input
              id="f-rate"
              type="number"
              inputMode="decimal"
              min="0"
              step="1"
              value={draft.minRate}
              onChange={(e) => set("minRate", e.target.value)}
            />
          </FormField>
          <FormField label="City" htmlFor="f-city">
            <Input id="f-city" value={draft.city} onChange={(e) => set("city", e.target.value)} placeholder="Any" />
          </FormField>
          <FormField label="Pharmacy chain" htmlFor="f-chain">
            <Select id="f-chain" value={draft.chainId} onChange={(e) => set("chainId", e.target.value)}>
              <option value="">Any</option>
              {(chains.data?.chains ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField
            label="Distance"
            htmlFor="f-radius"
            hint={hasPostal ? "Measured from your profile postal code" : undefined}
          >
            <Select
              id="f-radius"
              value={draft.radiusKm}
              onChange={(e) => set("radiusKm", e.target.value)}
              disabled={!hasPostal}
            >
              <option value="">Any distance</option>
              {RADII.map((r) => (
                <option key={r} value={r}>
                  Within {r} km
                </option>
              ))}
            </Select>
          </FormField>
          <div className="flex flex-wrap items-end gap-x-4">
            <label className="flex items-center gap-2 pb-2 text-sm text-brand-navy">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300"
                checked={draft.emergency}
                onChange={(e) => set("emergency", e.target.checked)}
              />
              Emergency, within 24 hours
            </label>
            <label className="flex items-center gap-2 pb-2 text-sm text-brand-navy">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300"
                checked={draft.fitsMyAvailability}
                onChange={(e) => set("fitsMyAvailability", e.target.checked)}
              />
              Fits my availability
            </label>
          </div>
        </div>
        <FilterChips label="Skills" items={SKILLS} selected={draft.skills} onChange={(v) => set("skills", v)} />
        <FilterChips label="Software" items={SOFTWARE} selected={draft.software} onChange={(v) => set("software", v)} />
        <FilterChips label="Languages" items={LANGUAGES} selected={draft.languages} onChange={(v) => set("languages", v)} />
        {!hasPostal && (
          <p className="mt-2 text-xs text-slate-500">
            <Link to="/worker/profile" className="font-semibold text-brand-blue hover:underline">
              Add your postal code
            </Link>{" "}
            to search by distance.
          </p>
        )}
        <div className="mt-3 flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setDraft(EMPTY);
              setApplied({ ...EMPTY, sort: applied.sort });
              setPage(1);
            }}
          >
            Reset
          </Button>
          <Button type="submit">Search</Button>
        </div>
      </form>

      <div className="flex justify-end">
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <span className="shrink-0">Sort by</span>
          <Select
            value={applied.sort}
            onChange={(e) => {
              setApplied((a) => ({ ...a, sort: e.target.value as ShiftSort }));
              setPage(1);
            }}
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value} disabled={o.value === "NEAREST" && !hasPostal}>
                {o.label}
              </option>
            ))}
          </Select>
        </label>
      </div>

      {results.isError && <ErrorBanner message={apiErrorText(results.error)} />}

      {results.isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : shifts.length === 0 ? (
        <EmptyState>No open shifts match these filters. Try widening the dates or distance.</EmptyState>
      ) : (
        <>
          <p className="text-sm text-slate-500">
            {total} shift{total === 1 ? "" : "s"}
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            {shifts.map((s) => (
              <ShiftCard key={s.id} shift={s} to={`/worker/shifts/${s.id}`} />
            ))}
          </div>
        </>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span className="text-sm text-slate-600">
            Page {page} of {pages}
          </span>
          <Button variant="secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}

function FilterChips({ label, items, selected, onChange }: {
  label: string;
  items: readonly { id: string; label: string }[];
  selected: string[];
  onChange: (v: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);

  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen(!open)} className="text-sm font-medium text-slate-700 hover:text-brand-blue">
        {label} {selected.length > 0 && <span className="text-brand-blue">({selected.length})</span>} {open ? "▾" : "▸"}
      </button>
      {open && (
        <div className="mt-1 flex max-h-32 flex-wrap gap-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => toggle(item.id)}
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
                selected.includes(item.id)
                  ? "border-brand-blue bg-brand-blue text-white"
                  : "border-slate-300 bg-white text-slate-600 hover:border-brand-blue"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
