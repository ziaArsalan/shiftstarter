import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { Card, CardTitle } from "@shared/components/Card";
import { useToast } from "@shared/components/Toast";
import { formatDate, type Booking, type Rating, type ReviewList } from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { ErrorBanner } from "../shifts/ShiftBits";
import type { BookingScope } from "../bookings/BookingCard";

const VALUES = [1, 2, 3, 4, 5];

export function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`${rating} out of 5 stars`} className="whitespace-nowrap text-amber-500">
      {VALUES.map((v) => (
        <span key={v} aria-hidden="true" className={v <= rating ? "" : "text-slate-300"}>
          ★
        </span>
      ))}
    </span>
  );
}

/** "4.8 ★ (12 ratings)", or "No ratings yet". */
export function RatingText({ rating }: { rating: Rating }) {
  if (rating.average === null) return <>No ratings yet</>;
  return (
    <>
      {rating.average.toFixed(1)} <span aria-hidden="true">★</span>
      <span className="sr-only">out of 5 stars</span> ({rating.count} rating{rating.count === 1 ? "" : "s"})
    </>
  );
}

/** On a completed booking: rate the other side once, and see both ratings. */
export function BookingReviewPanel({
  booking: b,
  scope,
  onChanged,
}: {
  booking: Booking;
  scope: BookingScope;
  onChanged: () => void;
}) {
  const { notify } = useToast();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (b.status !== "COMPLETED") return null;
  const other = scope === "worker" ? b.shift.organization.name : (b.worker.fullName ?? "the worker");
  const { given, received, canReview } = b.review;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api(`/bookings/${b.id}/review`, { method: "POST", body: { rating, comment: comment.trim() || undefined } });
      notify("Rating sent", "success");
      onChanged();
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle>Ratings</CardTitle>
      {canReview && (
        <div className="mt-2">
          <fieldset>
            <legend className="text-sm text-slate-700">How was this shift with {other}?</legend>
            <div className="mt-1 flex gap-1">
              {VALUES.map((v) => (
                <label
                  key={v}
                  className={`cursor-pointer rounded px-1 text-3xl leading-none focus-within:ring-2 focus-within:ring-brand-azure ${v <= rating ? "text-amber-500" : "text-slate-300"}`}
                >
                  <input type="radio" name={`rating-${b.id}`} value={v} checked={rating === v} onChange={() => setRating(v)} className="sr-only" />
                  <span aria-hidden="true">★</span>
                  <span className="sr-only">
                    {v} star{v === 1 ? "" : "s"}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="mt-3 block text-sm text-slate-700">
            Comment (optional)
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={2}
              maxLength={500}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-azure/40"
            />
          </label>
          <p className="mt-1 text-xs text-slate-500">
            {scope === "worker" ? "The pharmacy" : "The worker"} sees your stars and comment. You can&apos;t change a rating after sending it.
          </p>
          {error && (
            <div className="mt-2">
              <ErrorBanner message={error} />
            </div>
          )}
          <Button className="mt-3" onClick={() => void submit()} loading={busy} disabled={rating === 0}>
            Send rating
          </Button>
        </div>
      )}
      <dl className="mt-2 space-y-2 text-sm">
        {given && <ReviewLine label={scope === "worker" ? "You rated the pharmacy" : "Your pharmacy rated the worker"} review={given} />}
        {received && <ReviewLine label={scope === "worker" ? "The pharmacy rated you" : "The worker rated your pharmacy"} review={received} />}
      </dl>
    </Card>
  );
}

function ReviewLine({ label, review }: { label: string; review: { rating: number; comment: string | null } }) {
  return (
    <div>
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-slate-800">
        <Stars rating={review.rating} /> {review.comment && <span className="break-words">“{review.comment}”</span>}
      </dd>
    </div>
  );
}

/** Dashboard card: the average and the latest ratings about the viewer or their pharmacy. */
export function RatingsCard({ scope }: { scope: BookingScope }) {
  const { data, error } = useQuery({
    queryKey: ["reviews", scope],
    queryFn: () => api<ReviewList>(scope === "worker" ? "/workers/me/reviews" : "/orgs/me/reviews"),
  });
  return (
    <Card>
      <CardTitle>Ratings</CardTitle>
      {error ? (
        <ErrorBanner message={apiErrorText(error)} />
      ) : !data ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <>
          <p className="text-sm font-semibold text-slate-700">
            <RatingText rating={data} />
          </p>
          {data.count === 0 && (
            <p className="mt-1 text-sm text-slate-600">
              {scope === "worker" ? "Pharmacies can rate you after each completed shift." : "Workers can rate your pharmacy after each completed shift."}
            </p>
          )}
          <ul className="mt-3 space-y-3">
            {data.reviews.slice(0, 5).map((r) => (
              <li key={r.id} className="text-sm">
                <p className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-brand-navy">{r.from}</span>
                  <Stars rating={r.rating} />
                </p>
                <p className="break-words text-slate-600">
                  {formatDate(r.shiftDate)}
                  {r.comment ? ` · “${r.comment}”` : ""}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
