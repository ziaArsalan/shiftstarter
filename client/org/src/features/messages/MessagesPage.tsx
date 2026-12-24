import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Spinner } from "@shared/components/Spinner";
import { formatDate, relativeTime, type ConversationSummary } from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { EmptyState, ErrorBanner, PageHeader } from "../shifts/ShiftBits";

type Area = "worker" | "org";

function useConversations(area: Area) {
  return useQuery({
    queryKey: ["conversations", area],
    queryFn: () => api<{ conversations: ConversationSummary[] }>(`/conversations?scope=${area}`),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

/** Header link beside the bell, with the number of unread messages. */
export function MessagesLink({ area }: { area: Area }) {
  const { data } = useConversations(area);
  const unread = data?.conversations.reduce((n, c) => n + c.unread, 0) ?? 0;
  return (
    <Link
      to={`/${area}/messages`}
      aria-label={unread > 0 ? `Messages, ${unread} unread` : "Messages"}
      className="relative rounded-md p-2 text-brand-navy hover:bg-surface-muted"
    >
      <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 5h16v11H9l-5 4V5z" />
      </svg>
      {unread > 0 && (
        <span className="absolute -right-0.5 -top-0.5 min-w-[1.25rem] rounded-full bg-red-600 px-1 text-center text-[11px] font-bold leading-5 text-white">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}

/** /worker/messages and /org/messages: one conversation per booking, latest first. */
export function MessagesPage({ area }: { area: Area }) {
  const { data, isLoading, error } = useConversations(area);
  const items = data?.conversations ?? [];
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Messages" subtitle="One conversation for each booking." />
      {error && <ErrorBanner message={apiErrorText(error)} />}
      {isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : items.length === 0 ? (
        !error && (
          <EmptyState>
            No messages yet.{" "}
            <Link to={`/${area}/bookings`} className="font-semibold text-brand-blue hover:underline">
              Open a booking
            </Link>{" "}
            to write the first one.
          </EmptyState>
        )
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {items.map((c) => (
            <li key={c.bookingId}>
              <Link to={`/${area}/bookings/${c.bookingId}`} className="flex items-start gap-3 px-4 py-3 hover:bg-surface-muted">
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-brand-navy ${c.unread > 0 ? "font-bold" : "font-semibold"}`}>{c.title}</p>
                  <p className="truncate text-xs text-slate-500">
                    {c.shiftTitle} · {formatDate(c.shiftDate)}
                  </p>
                  <p className={`mt-1 truncate text-sm ${c.unread > 0 ? "text-slate-800" : "text-slate-600"}`}>
                    {c.lastMessage.mine ? "You: " : ""}
                    {c.lastMessage.body}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs text-slate-500">{relativeTime(c.lastMessage.createdAt)}</p>
                  {c.unread > 0 && (
                    <span className="mt-1 inline-block rounded-full bg-red-600 px-2 text-xs font-bold leading-5 text-white">
                      {c.unread} new
                    </span>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
