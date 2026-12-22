import { useState, useMemo } from "react";

interface BubbleOption {
  id: string;
  label: string;
  group?: string;
}

interface TapBubbleProps {
  options: BubbleOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
  multi?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  columns?: 2 | 3 | 4;
}

export function TapBubble({
  options,
  selected,
  onChange,
  multi = false,
  searchable = false,
  searchPlaceholder = "Search...",
  columns = 3,
}: TapBubbleProps) {
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    if (!search.trim()) return options;
    const q = search.toLowerCase();
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, search]);

  const groups = useMemo(() => {
    const map = new Map<string, BubbleOption[]>();
    for (const opt of filtered) {
      const g = opt.group ?? "";
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(opt);
    }
    return map;
  }, [filtered]);

  function toggle(id: string) {
    if (multi) {
      onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
    } else {
      onChange(selected.includes(id) ? [] : [id]);
    }
  }

  const colClass =
    columns === 2
      ? "grid-cols-2"
      : columns === 4
        ? "grid-cols-2 sm:grid-cols-4"
        : "grid-cols-2 sm:grid-cols-3";

  return (
    <div>
      {searchable && (
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={searchPlaceholder}
          className="mb-4 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-blue focus:outline-none focus:ring-1 focus:ring-brand-azure"
        />
      )}
      {[...groups.entries()].map(([group, opts]) => (
        <div key={group} className={group ? "mb-4" : ""}>
          {group && (
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              {group}
            </h4>
          )}
          <div className={`grid gap-2 ${colClass}`}>
            {opts.map((opt) => {
              const active = selected.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => toggle(opt.id)}
                  className={`min-h-[44px] rounded-lg border px-3 py-2.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2 ${
                    active
                      ? "border-brand-blue bg-brand-blue/10 text-brand-navy ring-1 ring-brand-blue"
                      : "border-slate-200 bg-white text-slate-700 hover:border-brand-azure hover:bg-slate-50"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {filtered.length === 0 && (
        <p className="py-4 text-center text-sm text-slate-500">No results for &ldquo;{search}&rdquo;</p>
      )}
    </div>
  );
}
