import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { Card } from "@shared/components/Card";
import { endSentence, formatDateTime } from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { ErrorBanner } from "../shifts/ShiftBits";

export interface AvailabilityResponse {
  availability: Array<{ id: string; startAt: string; endAt: string }>;
  sameDay: { available: boolean; until: string | null };
}

export function useAvailability() {
  return useQuery({
    queryKey: ["availability"],
    queryFn: () => api<AvailabilityResponse>("/workers/me/availability"),
  });
}

/** One tap: free for emergency shifts over the next 24 hours, or not. */
export function SameDaySwitch() {
  const queryClient = useQueryClient();
  const { data } = useAvailability();
  const change = useMutation({
    mutationFn: (available: boolean) =>
      api<AvailabilityResponse>("/workers/me/availability/same-day", { method: "PUT", body: { available } }),
    onSuccess: (next) => queryClient.setQueryData(["availability"], next),
  });
  if (!data) return null;
  const { available, until } = data.sameDay;

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-brand-navy">
            {available ? "You're available for same-day shifts" : "Free to work today?"}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            {available && until
              ? `${endSentence(`Until ${formatDateTime(until)}`)} Pharmacies with a shift in that time see one more available worker.`
              : "Turn this on to count as available for the next 24 hours."}
          </p>
        </div>
        <Button variant={available ? "secondary" : "primary"} loading={change.isPending} onClick={() => change.mutate(!available)}>
          {available ? "I'm not available" : "I'm available"}
        </Button>
      </div>
      {change.isError && (
        <div className="mt-3">
          <ErrorBanner message={apiErrorText(change.error)} />
        </div>
      )}
    </Card>
  );
}
