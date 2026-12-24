import { useCallback, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { apiErrorText } from "./api";
import { cachedGet } from "./cache";
import type { Rating } from "./marketplace";
import { startOfToday } from "./shifts";

/** GET /workers/me/summary (server/src/modules/workers/summary.service.ts). */
export interface WorkerSummary {
  paymentsEnabled: boolean;
  completedShifts: number;
  minutes: number;
  averageRateCents: number | null;
  waitingCents: number;
  processingCents: number;
  paidCents: number;
  earnedCents: number;
  bookedAhead: number;
  rewardsEarnedCents: number;
  /** All time. Missing in numbers saved by an older version of the app. */
  rating?: Rating;
}

export type Period = "week" | "month" | "all";

/** The first moment of this week (Sunday, as on the calendar) or month, on this phone. */
function startOf(period: Period): Date | null {
  if (period === "all") return null;
  const d = startOfToday();
  d.setDate(period === "month" ? 1 : d.getDate() - d.getDay());
  return d;
}

export function useSummary(period: Period) {
  const { user } = useAuth();
  const userId = user?.id;
  const [state, setState] = useState<{ period: Period; data: WorkerSummary } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    const from = startOf(period);
    try {
      const { data } = await cachedGet<WorkerSummary>(
        userId,
        `/workers/me/summary${from ? `?from=${encodeURIComponent(from.toISOString())}` : ""}`,
      );
      setState({ period, data });
      setError(null);
    } catch (err) {
      setError(apiErrorText(err));
    }
  }, [userId, period]);

  // Numbers from another period never show under this one's name.
  return { summary: state?.period === period ? state.data : null, error, load };
}

export function hoursText(minutes: number): string {
  return `${Math.round(minutes / 6) / 10}h`;
}

/** Fits inside a ring: "$520", "$6.6k". */
export function shortDollars(cents: number): string {
  const d = cents / 100;
  return d >= 1000 ? `$${(Math.floor(d / 100) / 10).toFixed(1)}k` : `$${Math.round(d)}`;
}
