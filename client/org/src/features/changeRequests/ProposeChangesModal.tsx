import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@shared/components/Button";
import { FormField } from "@shared/components/FormField";
import { Textarea } from "@shared/components/Input";
import { Modal } from "@shared/components/Modal";
import type { TermChanges, Terms } from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { TermsEditor } from "./TermsEditor";
import { changeCount, diffTerms, termsToForm } from "./terms";

/**
 * Propose a set of term changes: org counter offer, org change on a booked
 * shift. `baseline` is what the API diffs against (≥ 1 field must differ, none
 * equal — so only differing fields are sent). `mustDifferFrom` (a counter) also
 * requires a difference from the offer being answered. Submit stays disabled
 * until those hold; the API is still the guard.
 */
export function ProposeChangesModal({
  title,
  intro,
  baseline,
  initial,
  referenceLabel,
  mustDifferFrom,
  submitLabel,
  onSubmit,
  onClose,
}: {
  title: string;
  intro?: ReactNode;
  baseline: Terms;
  initial?: Terms;
  referenceLabel?: string;
  mustDifferFrom?: Terms;
  submitLabel: string;
  onSubmit: (changes: TermChanges, note: string | undefined) => Promise<void>;
  onClose: () => void;
}) {
  const [form, setForm] = useState(() => termsToForm(initial ?? baseline));
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const diff = useMemo(() => diffTerms(baseline, form), [baseline, form]);
  const vsOffer = useMemo(
    () => (mustDifferFrom ? diffTerms(mustDifferFrom, form) : null),
    [mustDifferFrom, form],
  );
  const hasErrors = Object.keys(diff.errors).length > 0;
  const count = changeCount(diff.changes);
  const sameAsOffer = vsOffer !== null && changeCount(vsOffer.changes) === 0;
  const disabledReason = hasErrors
    ? "Fix the highlighted fields."
    : count === 0
      ? "Change at least one term."
      : sameAsOffer
        ? "This matches their offer. Accept it instead of countering."
        : null;

  async function submit() {
    if (disabledReason) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(diff.changes, note.trim() || undefined);
    } catch (err) {
      setError(apiErrorText(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={title}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <span className="mr-auto self-center text-xs text-slate-500">
            {disabledReason ?? `${count} term${count === 1 ? "" : "s"} changed`}
          </span>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={disabledReason !== null} loading={busy}>
            {submitLabel}
          </Button>
        </>
      }
    >
      {intro && <div className="mb-4 text-sm text-slate-600">{intro}</div>}
      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}
      <TermsEditor reference={baseline} referenceLabel={referenceLabel} value={form} onChange={setForm} diff={diff} />
      <div className="mt-4">
        <FormField label="Note (optional)" htmlFor="propose-note">
          <Textarea id="propose-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </FormField>
      </div>
    </Modal>
  );
}
