import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { Card, CardTitle } from "@shared/components/Card";
import { formatDateTime, type ConversationMessages } from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { ErrorBanner } from "../shifts/ShiftBits";

/** Messages about one booking. Checks for new ones every 10 seconds while it is on screen. */
export function BookingConversation({ bookingId }: { bookingId: string }) {
  const queryClient = useQueryClient();
  const key = ["messages", bookingId];
  const { data, error: loadError } = useQuery({
    queryKey: key,
    queryFn: () => api<ConversationMessages>(`/bookings/${bookingId}/messages`),
    refetchInterval: 10_000,
    refetchOnWindowFocus: true,
  });
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);

  const lastId = data?.messages.at(-1)?.id;
  const unread = data?.messages.some((m) => !m.mine && !m.readAt) ?? false;

  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [lastId]);

  useEffect(() => {
    if (!unread) return;
    api(`/bookings/${bookingId}/messages/read`, { method: "POST" })
      .then(() => {
        for (const queryKey of [["messages", bookingId], ["conversations"], ["bookings"], ["notifications"]]) {
          void queryClient.invalidateQueries({ queryKey });
        }
      })
      .catch(() => undefined); // Tried again with the next message or visit.
  }, [unread, lastId, bookingId, queryClient]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      queryClient.setQueryData(key, await api<ConversationMessages>(`/bookings/${bookingId}/messages`, { method: "POST", body: { body } }));
      setText("");
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <Card>
      <CardTitle>Messages</CardTitle>
      {!data ? (
        loadError ? <ErrorBanner message={apiErrorText(loadError)} /> : <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <>
          {data.messages.length === 0 ? (
            <p className="text-sm text-slate-600">
              {data.canSend ? `No messages yet. Ask ${data.title} anything about this shift.` : "There are no messages for this booking."}
            </p>
          ) : (
            <ol ref={list} aria-label="Messages" className="max-h-96 space-y-3 overflow-y-auto pr-1">
              {data.messages.map((m) => (
                <li key={m.id} className={`flex flex-col ${m.mine ? "items-end" : "items-start"}`}>
                  <p
                    className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-sm ${
                      m.mine ? "bg-brand-blue text-white" : "bg-surface-muted text-slate-800"
                    }`}
                  >
                    {m.body}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {m.senderName ? `${m.senderName} · ` : ""}
                    {formatDateTime(m.createdAt)}
                    {m.mine && m.readAt ? " · Read" : ""}
                  </p>
                </li>
              ))}
            </ol>
          )}
          {data.canSend ? (
            <form onSubmit={(e) => void send(e)} className="mt-4 flex items-end gap-2">
              <label className="flex-1">
                <span className="sr-only">Your message</span>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={2}
                  maxLength={2000}
                  placeholder="Write a message"
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-azure/40"
                />
              </label>
              <Button type="submit" loading={sending} disabled={!text.trim()}>
                Send
              </Button>
            </form>
          ) : (
            <p className="mt-3 text-sm text-slate-500">This booking was cancelled, so you can&apos;t send new messages.</p>
          )}
          {error && (
            <div className="mt-3">
              <ErrorBanner message={error} />
            </div>
          )}
        </>
      )}
    </Card>
  );
}
