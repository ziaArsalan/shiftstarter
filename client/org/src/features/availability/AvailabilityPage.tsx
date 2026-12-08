import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { Card, CardTitle } from "@shared/components/Card";
import { FormField } from "@shared/components/FormField";
import { Input } from "@shared/components/Input";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";
import { formatShiftWindow, fromLocalInput, hoursBetween } from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { EmptyState, ErrorBanner, PageHeader } from "../shifts/ShiftBits";

interface AvailabilityWindow {
  id: string;
  startAt: string;
  endAt: string;
}

/** /worker/availability — windows used by "fits my availability" and org-side matching. */
export function AvailabilityPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const query = useQuery({
    queryKey: ["availability"],
    queryFn: () => api<{ availability: AvailabilityWindow[] }>("/workers/me/availability"),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/workers/me/availability/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["availability"] });
      notify("Availability removed", "info");
    },
    onError: (err) => setError(apiErrorText(err)),
  });

  const startIso = fromLocalInput(start);
  const endIso = fromLocalInput(end);
  const localProblem =
    startIso && endIso && new Date(endIso) <= new Date(startIso) ? "End must be after start." : null;

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!startIso || !endIso || localProblem) return;
    setSaving(true);
    setError(null);
    try {
      await api("/workers/me/availability", { method: "POST", body: { startAt: startIso, endAt: endIso } });
      setStart("");
      setEnd("");
      notify("Availability added", "success");
      void queryClient.invalidateQueries({ queryKey: ["availability"] });
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setSaving(false);
    }
  }

  const windows = query.data?.availability ?? [];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Availability"
        subtitle="Tell pharmacies when you can work. Search can show only shifts that fit these times."
      />
      <Card>
        <CardTitle>Add a time window</CardTitle>
        <form onSubmit={add} className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <FormField label="From" htmlFor="av-start">
            <Input id="av-start" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
          </FormField>
          <FormField label="To" htmlFor="av-end" error={localProblem ?? undefined}>
            <Input id="av-end" type="datetime-local" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
          </FormField>
          <Button type="submit" loading={saving} disabled={!startIso || !endIso || localProblem !== null}>
            Add
          </Button>
        </form>
        {error && (
          <div className="mt-3">
            <ErrorBanner message={error} />
          </div>
        )}
      </Card>

      {query.isLoading ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : windows.length === 0 ? (
        <EmptyState>No upcoming availability yet.</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {windows.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-brand-navy">{formatShiftWindow(w.startAt, w.endAt)}</p>
                <p className="text-xs text-slate-500">{hoursBetween(w.startAt, w.endAt)} h</p>
              </div>
              <Button
                variant="ghost"
                onClick={() => remove.mutate(w.id)}
                loading={remove.isPending && remove.variables === w.id}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
