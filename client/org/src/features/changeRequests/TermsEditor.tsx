import { FormField } from "@shared/components/FormField";
import { Input } from "@shared/components/Input";
import { formatTermValue, type Terms } from "../../lib/marketplace";
import type { TermsDiff, TermsForm } from "./terms";

/**
 * Editable negotiable terms (ADR-017). Each field shows the reference value
 * ("Posted: $60.00/h") and is highlighted when it differs. Controlled: the
 * parent owns `value` and computes the diff with `diffTerms`.
 */
export function TermsEditor({
  reference,
  referenceLabel = "Posted",
  value,
  onChange,
  diff,
  idPrefix = "terms",
}: {
  reference: Terms;
  referenceLabel?: string;
  value: TermsForm;
  onChange: (next: TermsForm) => void;
  diff: TermsDiff;
  idPrefix?: string;
}) {
  const set = <K extends keyof TermsForm>(key: K, v: TermsForm[K]) => onChange({ ...value, [key]: v });
  const hint = (k: keyof Terms) => `${referenceLabel}: ${formatTermValue(k, reference)}`;
  const changed = (k: keyof Terms) => diff.changes[k] !== undefined;
  const ring = (k: keyof Terms) => (changed(k) ? "border-amber-400 bg-amber-50" : "");
  const id = (k: string) => `${idPrefix}-${k}`;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Hourly rate ($)" htmlFor={id("rate")} error={diff.errors.hourlyRate} hint={hint("hourlyRate")}>
          <Input
            id={id("rate")}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.5"
            value={value.hourlyRate}
            onChange={(e) => set("hourlyRate", e.target.value)}
            className={ring("hourlyRate")}
          />
        </FormField>
        <div className="hidden sm:block" />
        <FormField label="Start" htmlFor={id("start")} error={diff.errors.startAt} hint={hint("startAt")}>
          <Input
            id={id("start")}
            type="datetime-local"
            value={value.startAt}
            onChange={(e) => set("startAt", e.target.value)}
            className={ring("startAt")}
          />
        </FormField>
        <FormField label="End" htmlFor={id("end")} error={diff.errors.endAt} hint={hint("endAt")}>
          <Input
            id={id("end")}
            type="datetime-local"
            value={value.endAt}
            onChange={(e) => set("endAt", e.target.value)}
            className={ring("endAt")}
          />
        </FormField>
        <FormField
          label="Commute reimbursement, round trip ($)"
          htmlFor={id("commute")}
          error={diff.errors.commute}
          hint={hint("commuteReimbursementCents")}
        >
          <Input
            id={id("commute")}
            type="number"
            inputMode="decimal"
            min="0"
            step="1"
            placeholder="0"
            value={value.commute}
            onChange={(e) => set("commute", e.target.value)}
            className={ring("commuteReimbursementCents")}
          />
        </FormField>
        <FormField
          label="Accommodation reimbursement ($)"
          htmlFor={id("accommodation")}
          error={diff.errors.accommodation}
          hint={hint("accommodationReimbursementCents")}
        >
          <Input
            id={id("accommodation")}
            type="number"
            inputMode="decimal"
            min="0"
            step="1"
            placeholder="0"
            value={value.accommodation}
            onChange={(e) => set("accommodation", e.target.value)}
            className={ring("accommodationReimbursementCents")}
          />
        </FormField>
      </div>
      <div className="flex flex-wrap gap-4">
        <Toggle
          id={id("assistant")}
          label="Assistant on site"
          checked={value.assistantOnSite}
          onChange={(v) => set("assistantOnSite", v)}
          changed={changed("assistantOnSite")}
          hint={hint("assistantOnSite")}
        />
        <Toggle
          id={id("technician")}
          label="Technician on site"
          checked={value.technicianOnSite}
          onChange={(v) => set("technicianOnSite", v)}
          changed={changed("technicianOnSite")}
          hint={hint("technicianOnSite")}
        />
      </div>
    </div>
  );
}

function Toggle({
  id,
  label,
  checked,
  onChange,
  changed,
  hint,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  changed: boolean;
  hint: string;
}) {
  return (
    <label
      htmlFor={id}
      className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
        changed ? "border-amber-400 bg-amber-50" : "border-slate-200"
      }`}
    >
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-blue"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="font-medium text-brand-navy">{label}</span>
        <span className="block text-xs text-slate-500">{hint}</span>
      </span>
    </label>
  );
}
