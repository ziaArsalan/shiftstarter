import { formatTermValue, TERM_KEYS, TERM_LABELS, type Terms } from "../../lib/marketplace";

/**
 * Side-by-side "Original vs Requested" table. Changed rows are highlighted;
 * unchanged rows are shown muted (or hidden with `changedOnly`).
 */
export function TermsDiff({
  original,
  proposed,
  originalLabel = "Original",
  proposedLabel = "Requested",
  changedOnly = false,
}: {
  original: Terms;
  proposed: Terms;
  originalLabel?: string;
  proposedLabel?: string;
  changedOnly?: boolean;
}) {
  const rows = TERM_KEYS.map((key) => {
    const before = formatTermValue(key, original);
    const after = formatTermValue(key, proposed);
    return { key, before, after, changed: before !== after };
  }).filter((r) => !changedOnly || r.changed);

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200">
      <table className="w-full text-sm">
        <thead className="bg-surface-muted text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2 font-semibold">Term</th>
            <th className="px-3 py-2 font-semibold">{originalLabel}</th>
            <th className="px-3 py-2 font-semibold">{proposedLabel}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={`border-t border-slate-100 ${r.changed ? "bg-amber-50" : ""}`}>
              <td className="px-3 py-2 font-medium text-brand-navy">{TERM_LABELS[r.key]}</td>
              <td className={`px-3 py-2 ${r.changed ? "text-slate-500 line-through" : "text-slate-600"}`}>
                {r.before}
              </td>
              <td className={`px-3 py-2 ${r.changed ? "font-semibold text-brand-ink" : "text-slate-600"}`}>
                {r.after}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
