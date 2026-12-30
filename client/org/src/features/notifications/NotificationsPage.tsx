import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { Spinner } from "@shared/components/Spinner";
import { formatDateTime, LIVE_REFRESH_MS, type AppNotification } from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { EmptyState, ErrorBanner, PageHeader } from "../shifts/ShiftBits";
import { markRead, notificationTarget, type NotificationArea, type NotificationList } from "./NotificationBell";

const PAGE_SIZE = 20;

/** /worker/notifications and /org/notifications — full in-app list. */
export function NotificationsPage({ area }: { area: NotificationArea }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [markingAll, setMarkingAll] = useState(false);

  const query = useQuery({
    queryKey: ["notifications", "page", unreadOnly, page],
    queryFn: () =>
      api<NotificationList>(`/notifications?page=${page}&pageSize=${PAGE_SIZE}&unreadOnly=${unreadOnly}`),
    refetchInterval: LIVE_REFRESH_MS,
  });
  const items = query.data?.notifications ?? [];
  const pages = Math.max(1, Math.ceil((query.data?.total ?? 0) / PAGE_SIZE));

  async function open(n: AppNotification) {
    if (!n.readAt) {
      await markRead(n.id).catch(() => undefined);
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    }
    navigate(notificationTarget(n, area));
  }

  async function markAllShown() {
    setMarkingAll(true);
    try {
      await Promise.all(items.filter((n) => !n.readAt).map((n) => markRead(n.id)));
    } finally {
      setMarkingAll(false);
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Notifications"
        subtitle={query.data ? `${query.data.unreadCount} unread` : undefined}
        actions={
          <>
            <Button variant="secondary" onClick={() => { setUnreadOnly((v) => !v); setPage(1); }}>
              {unreadOnly ? "Show all" : "Unread only"}
            </Button>
            <Button variant="secondary" onClick={markAllShown} loading={markingAll} disabled={!items.some((n) => !n.readAt)}>
              Mark these read
            </Button>
          </>
        }
      />
      {query.isError && <ErrorBanner message={apiErrorText(query.error)} />}
      {query.isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : items.length === 0 ? (
        <EmptyState>{unreadOnly ? "No unread notifications." : "No notifications yet."}</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {items.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => void open(n)}
                className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-surface-muted ${n.readAt ? "" : "bg-blue-50/60"}`}
              >
                <span
                  aria-hidden="true"
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-brand-blue"}`}
                />
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm ${n.readAt ? "text-slate-700" : "font-semibold text-brand-navy"}`}>
                    {n.title}
                  </span>
                  {n.body && <span className="block text-sm text-slate-500">{n.body}</span>}
                  <span className="block text-xs text-slate-400">{formatDateTime(n.createdAt)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span className="text-sm text-slate-600">
            Page {page} of {pages}
          </span>
          <Button variant="secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
