import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { api, apiErrorText } from "../lib/api";
import { cachedGet } from "../lib/cache";
import type { Booking, NotificationList, ShiftSearchResponse, WorkerApplication } from "../lib/marketplace";
import { startLiveRefresh } from "../lib/useLiveRefresh";
import { useAuth } from "./AuthContext";

/** GET /rewards/worker (server/src/modules/rewards/rewards.accounts.service.ts). */
export interface RewardSummary {
  account: {
    balanceCents: number;
    heldCents: number;
    availableCents: number;
    minRedeemCents: number;
    canRequestRedemption: boolean;
  };
  openRedemption: { id: string; amountCents: number; requestedAt: string } | null;
  /** Completed shifts still waiting for the pharmacy's payment. */
  pending: Array<RewardShift & { amountCents: number }>;
  totals: { earnedCents: number; redeemedCents: number; reversedCents: number; adjustedCents: number };
  history: RewardLine[];
  total: number;
}

export interface RewardShift {
  bookingId: string;
  shiftTitle: string;
  shiftDate: string;
  locationName: string;
  city: string;
}

export interface RewardLine {
  id: string;
  amountCents: number;
  createdAt: string;
  type: string;
  reason: string | null;
  note: string | null;
  shift: RewardShift | null;
}

interface WorkerData {
  applications: WorkerApplication[];
  bookings: Booking[];
  rewards: RewardSummary | null;
  /** Open shifts starting within 24 hours, for the worker's role. */
  emergencyCount: number;
  unread: number;
  loading: boolean;
  /** Showing the saved copy because the phone is offline. */
  offline: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const Context = createContext<WorkerData | null>(null);

/** What several worker screens and the tab bar share. Screens call refresh() on focus. */
export function WorkerDataProvider({ children }: { children: ReactNode }) {
  const { user, refreshMe } = useAuth();
  const userId = user?.id;
  const [data, setData] = useState<Omit<WorkerData, "refresh">>({
    applications: [],
    bookings: [],
    rewards: null,
    emergencyCount: 0,
    unread: 0,
    loading: true,
    offline: false,
    error: null,
  });
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    if (!userId) return;
    // An admin can verify or revoke a worker at any time; "can apply" comes from this.
    void refreshMe();
    const mine = ++seq.current;
    const [apps, bookings, rewards, today, alerts] = await Promise.allSettled([
      cachedGet<{ applications: WorkerApplication[] }>(userId, "/workers/me/applications?pageSize=100"),
      cachedGet<{ bookings: Booking[] }>(userId, "/bookings?scope=worker&order=desc&pageSize=100"),
      cachedGet<RewardSummary>(userId, "/rewards/worker"),
      api<ShiftSearchResponse>("/shifts?page=1&pageSize=1&emergency=true"),
      api<NotificationList>("/notifications?page=1&pageSize=1&unreadOnly=true"),
    ]);
    if (mine !== seq.current) return;
    const failed = [apps, bookings].find((r) => r.status === "rejected");
    setData((d) => ({
      applications: apps.status === "fulfilled" ? apps.value.data.applications : d.applications,
      bookings: bookings.status === "fulfilled" ? bookings.value.data.bookings : d.bookings,
      rewards: rewards.status === "fulfilled" ? rewards.value.data : d.rewards,
      emergencyCount: today.status === "fulfilled" ? today.value.total : 0,
      unread: alerts.status === "fulfilled" ? alerts.value.unreadCount : d.unread,
      loading: false,
      offline: [apps, bookings, rewards].some((r) => r.status === "fulfilled" && r.value.stale),
      error: failed ? apiErrorText((failed as PromiseRejectedResult).reason) : null,
    }));
  }, [userId, refreshMe]);

  useEffect(() => {
    void refresh();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  // The unread badge and the emergency count, on every screen.
  useEffect(() => {
    if (!userId) return;
    return startLiveRefresh(async () => {
      const [today, alerts] = await Promise.all([
        api<ShiftSearchResponse>("/shifts?page=1&pageSize=1&emergency=true"),
        api<NotificationList>("/notifications?page=1&pageSize=1&unreadOnly=true"),
      ]);
      setData((d) =>
        d.emergencyCount === today.total && d.unread === alerts.unreadCount
          ? d
          : { ...d, emergencyCount: today.total, unread: alerts.unreadCount },
      );
    });
  }, [userId]);

  const value = useMemo(() => ({ ...data, refresh }), [data, refresh]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useWorkerData(): WorkerData {
  const v = useContext(Context);
  if (!v) throw new Error("useWorkerData must be used inside WorkerDataProvider");
  return v;
}
