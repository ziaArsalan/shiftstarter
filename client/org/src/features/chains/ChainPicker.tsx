import { useState, useRef, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import type { PharmacyChain } from "@shared/lib/types";
import { ChainLogo } from "../shifts/ShiftBits";

interface ChainPickerProps {
  value: string | null;
  province?: string | null;
  onChange: (chainId: string | null, chain: PharmacyChain | null) => void;
}

export function ChainPicker({ value, province, onChange }: ChainPickerProps) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const { data: allChains } = useQuery({
    queryKey: ["chains"],
    queryFn: () => api<{ chains: PharmacyChain[] }>("/chains"),
    staleTime: 5 * 60 * 1000,
  });

  const { data: popularData } = useQuery({
    queryKey: ["chains-popular", province],
    queryFn: () => api<{ chains: PharmacyChain[] }>(`/chains/popular/${province}`),
    enabled: !!province,
    staleTime: 5 * 60 * 1000,
  });

  const chains = allChains?.chains ?? [];
  const popular = popularData?.chains ?? [];
  const selectedChain = chains.find((c) => c.id === value) ?? null;

  const filtered = useMemo(() => {
    if (!search.trim()) return [];
    const q = search.toLowerCase();
    return chains
      .filter((c) => c.name.toLowerCase().includes(q))
      .slice(0, 20);
  }, [chains, search]);

  const showPopular = !search.trim() && popular.length > 0;
  const displayList = search.trim() ? filtered : popular;

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function handleSelect(chain: PharmacyChain) {
    onChange(chain.id, chain);
    setSearch("");
    setOpen(false);
  }

  function handleClear() {
    onChange(null, null);
    setSearch("");
  }

  return (
    <div ref={containerRef} className="relative">
      {selectedChain ? (
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2.5">
          <div className="flex items-center gap-2">
            <ChainLogo
              chain={selectedChain.logoAuthorized ? selectedChain : null}
              fallbackName={selectedChain.name}
              size="sm"
            />
            <span className="text-sm font-medium text-brand-navy">{selectedChain.name}</span>
            {selectedChain.category && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
                {selectedChain.category}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleClear}
            className="text-xs text-slate-400 hover:text-red-500"
          >
            Change
          </button>
        </div>
      ) : (
        <div>
          <div className="relative">
            <svg
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setOpen(true); }}
              onFocus={() => setOpen(true)}
              placeholder="Search pharmacy chain..."
              className="w-full rounded-lg border border-slate-300 py-2.5 pl-10 pr-3 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
            />
          </div>

          {open && (displayList.length > 0 || search.trim()) && (
            <div className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
              {showPopular && (
                <div className="border-b border-slate-100 px-3 py-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Popular in {province}
                  </span>
                </div>
              )}

              {displayList.map((chain) => (
                <button
                  key={chain.id}
                  type="button"
                  onClick={() => handleSelect(chain)}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition hover:bg-slate-50"
                >
                  <ChainLogo
                    chain={chain.logoAuthorized ? chain : null}
                    fallbackName={chain.name}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-brand-navy">{chain.name}</p>
                    <div className="flex gap-2 text-xs text-slate-400">
                      {chain.category && <span>{chain.category}</span>}
                      {chain.storeCount && <span>{chain.storeCount} locations</span>}
                    </div>
                  </div>
                </button>
              ))}

              {search.trim() && filtered.length === 0 && (
                <div className="px-3 py-4 text-center text-sm text-slate-500">
                  No chains match &ldquo;{search}&rdquo;
                </div>
              )}

              <button
                type="button"
                onClick={() => { onChange(null, null); setOpen(false); setSearch(""); }}
                className="flex w-full items-center gap-3 border-t border-slate-100 px-3 py-2.5 text-left transition hover:bg-slate-50"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-400">
                  —
                </div>
                <span className="text-sm text-slate-600">Independent (no chain)</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
