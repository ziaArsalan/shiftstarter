import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Spinner } from "@shared/components/Spinner";
import type { Booking, BookingStatus } from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { EmptyState, ErrorBanner, PageHeader } from "../shifts/ShiftBits";
import { BookingConversation } from "../messages/BookingConversation";
import { BookingReviewPanel } from "../reviews/Reviews";
import { BookingCard, type BookingScope } from "./BookingCard";

const TABS: Array<{ value: BookingStatus | ""; label: string }> = [
  { value: "", label: "All" },
  { value: "CONFIRMED", label: "Upcoming" },
  { value: "CHECKED_IN", label: "Checked in" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
];

/** /org/bookings (org scope) and /worker/bookings (worker scope). */
export function BookingsPage({ scope }: { scope: BookingScope }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<BookingStatus | "">("");
  const query = useQuery({
    queryKey: ["bookings", scope, status],
    queryFn: () =>
      api<{ bookings: Booking[]; total: number }>(
        `/bookings?scope=${scope}&pageSize=100${status ? `&status=${status}` : ""}`,
      ),
  });
  const bookings = query.data?.bookings ?? [];
  const pendingChanges = bookings.filter((b) => b.openChangeRequest).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={scope === "worker" ? "My bookings" : "Bookings"}
        subtitle={
          scope === "worker"
            ? "Your confirmed shifts and their agreed terms."
            : "Booked shifts across your locations, with the terms each worker agreed to."
        }
      />
      {pendingChanges > 0 && scope === "worker" && (
        <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm font-medium text-blue-800">
          {pendingChanges} booking{pendingChanges === 1 ? " has" : "s have"} a change request waiting for you.
        </p>
      )}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter by status">
        {TABS.map((t) => (
          <button
            key={t.value || "all"}
            role="tab"
            aria-selected={status === t.value}
            onClick={() => setStatus(t.value)}
            className={`rounded-full px-3 py-1 text-sm font-medium ${
              status === t.value ? "bg-brand-blue text-white" : "bg-white text-brand-navy hover:bg-slate-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {query.isError && <ErrorBanner message={apiErrorText(query.error)} />}
      {query.isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : bookings.length === 0 ? (
        <EmptyState>
          {scope === "worker" ? (
            <>
              No bookings yet.{" "}
              <Link to="/worker/shifts" className="font-semibold text-brand-blue hover:underline">
                Find a shift
              </Link>
            </>
          ) : (
            "No bookings yet. Assign an applicant on one of your shifts to create one."
          )}
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {bookings.map((b) => (
            <BookingCard
              key={b.id}
              booking={b}
              scope={scope}
              onChanged={() => void queryClient.invalidateQueries({ queryKey: ["bookings"] })}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** /org/bookings/:id and /worker/bookings/:id */
export function BookingDetailPage({ scope }: { scope: BookingScope }) {
  const { id = "" } = useParams();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["bookings", "one", id],
    queryFn: () => api<{ booking: Booking }>(`/bookings/${id}`),
  });
  const back = scope === "worker" ? "/worker/bookings" : "/org/bookings";
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link to={back} className="text-sm font-semibold text-brand-blue hover:underline">
        ← All bookings
      </Link>
      {query.isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : query.data ? (
        <>
          <BookingCard
            booking={query.data.booking}
            scope={scope}
            showLink={false}
            onChanged={() => void queryClient.invalidateQueries({ queryKey: ["bookings"] })}
          />
          <BookingReviewPanel
            booking={query.data.booking}
            scope={scope}
            onChanged={() => void queryClient.invalidateQueries({ queryKey: ["bookings"] })}
          />
          <BookingConversation bookingId={query.data.booking.id} />
          {scope === "org" && (
            <Link
              to={`/org/shifts/${query.data.booking.shiftId}`}
              className="inline-block text-sm font-semibold text-brand-blue hover:underline"
            >
              View the shift and its history →
            </Link>
          )}
        </>
      ) : (
        <ErrorBanner message={apiErrorText(query.error)} />
      )}
    </div>
  );
}
