import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { Input } from "@shared/components/Input";
import type { PharmacyChain } from "@shared/lib/types";
import { ChainLogo } from "../shifts/ShiftBits";
import { MIN_SEARCH_LENGTH, groupByCategory, searchChains, searchKey } from "./chainSearch";

/** A catalog chain, a typed name, or neither (independent). */
export interface ChainChoice {
  chainId: string | null;
  chainOther: string | null;
}

interface ChainPickerProps {
  value: ChainChoice;
  /** Province code of the pharmacy, when known. */
  province?: string | null;
  onChange: (choice: ChainChoice) => void;
}

const HEADING = "px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500";
const ROW = "flex min-h-[44px] w-full items-center gap-3 px-3 py-2 text-left text-sm transition hover:bg-slate-50";

/** Logos show only once the chain has authorized them. */
const brand = (chain: PharmacyChain) => (chain.logoAuthorized ? chain : null);

export function ChainPicker({ value, province = null, onChange }: ChainPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [typing, setTyping] = useState(false);
  const [otherName, setOtherName] = useState("");
  const [browsing, setBrowsing] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [allCanada, setAllCanada] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const { data: catalog } = useQuery({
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

  const chains = catalog?.chains ?? [];
  const popular = popularData?.chains ?? [];
  const selected = chains.find((c) => c.id === value.chainId) ?? null;
  const searching = searchKey(search).length >= MIN_SEARCH_LENGTH;
  const results = searchChains(chains, search);
  const groups = groupByCategory(chains, allCanada ? null : province);

  function close() {
    setOpen(false);
    setSearch("");
    setTyping(false);
    setBrowsing(false);
    setOpenGroup(null);
  }

  useEffect(() => {
    function onPointerDown(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) close();
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  function choose(choice: ChainChoice) {
    onChange(choice);
    close();
  }

  function startTyping() {
    setOtherName(value.chainOther ?? search.trim());
    setTyping(true);
  }

  const chainRow = (chain: PharmacyChain) => (
    <button
      key={chain.id}
      type="button"
      onClick={() => choose({ chainId: chain.id, chainOther: null })}
      className={ROW}
    >
      <ChainLogo chain={brand(chain)} fallbackName={chain.name} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-brand-navy">{chain.name}</span>
        {chain.category && <span className="block text-xs text-slate-500">{chain.category}</span>}
      </span>
    </button>
  );

  if (!open) {
    const name = selected?.name ?? value.chainOther ?? (value.chainId ? "Loading…" : "Independent (no chain)");
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <ChainLogo chain={selected ? brand(selected) : null} fallbackName={name} size="sm" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-brand-navy">{name}</p>
            {value.chainOther && <p className="text-xs text-slate-500">We&apos;ll review this name and add it if it&apos;s a chain.</p>}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="min-h-[44px] px-2 text-sm font-medium text-brand-blue hover:underline"
        >
          Change
        </button>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="rounded-lg border border-slate-300 bg-white">
      <div className="p-2">
        <Input
          type="search"
          autoFocus
          aria-label="Search pharmacy chains"
          placeholder="Search chains, e.g. whole or save"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setTyping(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault(); // do not submit the form around the picker
            if (e.key === "Escape") close();
          }}
        />
      </div>

      <div className="max-h-80 overflow-y-auto">
        {searching ? (
          results.length > 0 ? (
            results.map(chainRow)
          ) : (
            <p className="px-3 py-3 text-sm text-slate-600">
              No chain matches &ldquo;{search.trim()}&rdquo;. Check the spelling, try the name on the sign, or pick Other.
            </p>
          )
        ) : browsing ? (
          <>
            <div className="flex items-center justify-between pr-3">
              <p className={HEADING}>{province && !allCanada ? `Chains in ${province}` : "All chains in Canada"}</p>
              {province && (
                <button
                  type="button"
                  onClick={() => setAllCanada((v) => !v)}
                  className="text-xs font-medium text-brand-blue hover:underline"
                >
                  {allCanada ? `Show ${province} only` : "Show all Canada"}
                </button>
              )}
            </div>
            {groups.map((g) => (
              <div key={g.id} className="border-t border-slate-100">
                <button
                  type="button"
                  aria-expanded={openGroup === g.id}
                  onClick={() => setOpenGroup((cur) => (cur === g.id ? null : g.id))}
                  className={`${ROW} justify-between font-medium text-brand-navy`}
                >
                  <span>{g.label}</span>
                  <span className="text-slate-500">
                    {g.chains.length} {openGroup === g.id ? "▾" : "›"}
                  </span>
                </button>
                {openGroup === g.id && g.chains.map(chainRow)}
              </div>
            ))}
          </>
        ) : (
          <>
            {popular.length > 0 && (
              <>
                <p className={HEADING}>Popular in {province}</p>
                <div className="grid grid-cols-3 gap-2 px-3 pb-2">
                  {popular.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => choose({ chainId: c.id, chainOther: null })}
                      className="flex flex-col items-center gap-1 rounded-lg border border-slate-200 p-2 text-center text-xs font-medium text-brand-navy transition hover:border-brand-azure hover:bg-slate-50"
                    >
                      <ChainLogo chain={brand(c)} fallbackName={c.name} size="sm" />
                      {c.name}
                    </button>
                  ))}
                </div>
              </>
            )}
            <button
              type="button"
              onClick={() => setBrowsing(true)}
              className={`${ROW} border-t border-slate-100 font-medium text-brand-blue`}
            >
              Browse all by category ›
            </button>
          </>
        )}
      </div>

      {/* Always in reach, whatever is shown above. */}
      <div className="border-t border-slate-200">
        <button type="button" onClick={() => choose({ chainId: null, chainOther: null })} className={ROW}>
          Independent (no chain)
        </button>
        {typing ? (
          <div className="flex items-center gap-2 border-t border-slate-100 p-2">
            <Input
              autoFocus
              aria-label="Name on the pharmacy's sign"
              placeholder="Name on the sign"
              maxLength={160}
              value={otherName}
              onChange={(e) => setOtherName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (otherName.trim().length >= 2) choose({ chainId: null, chainOther: otherName.trim() });
              }}
            />
            <Button
              disabled={otherName.trim().length < 2}
              onClick={() => choose({ chainId: null, chainOther: otherName.trim() })}
            >
              Use
            </Button>
          </div>
        ) : (
          <button type="button" onClick={startTyping} className={`${ROW} border-t border-slate-100`}>
            Other (type the name)
          </button>
        )}
      </div>
    </div>
  );
}
