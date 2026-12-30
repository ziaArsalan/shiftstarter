import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { LIVE_REFRESH_MS, relativeTime, type AppNotification } from "../../lib/marketplace";

export type NotificationArea = "worker" | "org";

export interface NotificationList {
  notifications: AppNotification[];
  unreadCount: number;
  total: number;
}

/** Where a notification should take the user, from the ids in its `data`. */
export function notificationTarget(n: AppNotification, area: NotificationArea): string {
  const d = (n.data ?? {}) as Record<string, unknown>;
  const str = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : null);
  const bookingId = str("bookingId");
  const shiftId = str("shiftId");
  if (n.type.startsWith("REWARD_") || n.type.startsWith("REDEMPTION_")) {
    return area === "worker" ? "/worker/rewards" : "/org/rewards";
  }
  if (n.type.startsWith("PAYMENT_") && area === "org") return "/org/billing";
  if (n.type.startsWith("PAYOUT_") && area === "worker") return "/worker/payouts";
  if (area === "worker") {
    if (bookingId) return `/worker/bookings/${bookingId}`;
    if (str("applicationId") || str("changeRequestId")) return "/worker/applications";
    if (shiftId) return `/worker/shifts/${shiftId}`;
    return "/worker/notifications";
  }
  if (bookingId && /^(BOOKING|HOURS|MESSAGE|REVIEW)_/.test(n.type)) return `/org/bookings/${bookingId}`;
  if (shiftId) return `/org/shifts/${shiftId}`;
  if (bookingId) return `/org/bookings/${bookingId}`;
  return "/org/notifications";
}

export async function markRead(id: string) {
  await api(`/notifications/${id}/read`, { method: "PATCH" });
}

/** Header bell: unread count, latest few, link to the full list. Polls while the tab is open. */
export function NotificationBell({ area }: { area: NotificationArea }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const { data } = useQuery({
    queryKey: ["notifications", "bell"],
    queryFn: () => api<NotificationList>("/notifications?pageSize=6"),
    refetchInterval: LIVE_REFRESH_MS,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const unread = data?.unreadCount ?? 0;
  const items = data?.notifications ?? [];

  async function openItem(n: AppNotification) {
    setOpen(false);
    if (!n.readAt) {
      try {
        await markRead(n.id);
      } finally {
        void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      }
    }
    navigate(notificationTarget(n, area));
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        className="relative rounded-md p-2 text-brand-navy hover:bg-surface-muted"
      >
        <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2c0 .5-.2 1-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-[1.25rem] rounded-full bg-red-600 px-1 text-center text-[11px] font-bold leading-5 text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-80 max-w-[90vw] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
            <p className="text-sm font-semibold text-brand-navy">Notifications</p>
            <Link
              to={`/${area}/notifications`}
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-brand-blue hover:underline"
            >
              See all
            </Link>
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-slate-500">You&apos;re all caught up.</p>
          ) : (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => void openItem(n)}
                    className={`block w-full px-4 py-3 text-left hover:bg-surface-muted ${n.readAt ? "" : "bg-blue-50/60"}`}
                  >
                    <p className={`text-sm ${n.readAt ? "text-slate-700" : "font-semibold text-brand-navy"}`}>{n.title}</p>
                    {n.body && <p className="line-clamp-2 text-xs text-slate-500">{n.body}</p>}
                    <p className="mt-0.5 text-[11px] text-slate-400">{relativeTime(n.createdAt)}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
