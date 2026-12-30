import { useCallback, useEffect, useState } from "react";
import { Linking, Platform } from "react-native";
import { useAuth } from "../contexts/AuthContext";
import { useWorkerData } from "../contexts/WorkerDataContext";
import { apiErrorText } from "./api";
import { cachedGet } from "./cache";
import { bookingTerms, type Booking, type PayStage } from "./marketplace";
import { dollarsFromCents, shiftPay } from "./shifts";

/** One booking: shown at once from the shared list, then read fresh (it may be older than that list). */
export function useBooking(id: string) {
  const { user } = useAuth();
  const { bookings } = useWorkerData();
  const userId = user?.id;
  const [fresh, setFresh] = useState<Booking | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const { data } = await cachedGet<{ booking: Booking }>(userId, `/bookings/${id}`);
      setFresh(data.booking);
      setError(null);
    } catch (err) {
      setError(apiErrorText(err));
    }
  }, [userId, id]);

  return { booking: fresh ?? bookings.find((b) => b.id === id) ?? null, error, load, setBooking: setFresh };
}

/** The time, updated while a screen that counts is open. */
export function useNow(everyMs = 15_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

/** Agreed pay without reimbursements, in cents. */
export function payCents(b: Booking): number {
  return Math.round(shiftPay(bookingTerms(b)) * 100);
}

export function reimbursementCents(b: Booking): number {
  return b.commuteReimbursementCents + b.accommodationReimbursementCents;
}

/** Everything the worker is due for a shift. RxRewards are never part of it. */
export function totalPayCents(b: Booking): number {
  return payCents(b) + reimbursementCents(b);
}

/** "$5 for the shift + $10 boost" */
export function rewardParts(b: Booking): string {
  const base = `${dollarsFromCents(b.baseRewardCents)} for the shift`;
  return b.rewardBoostCents > 0 ? `${base} + ${dollarsFromCents(b.rewardBoostCents)} boost` : base;
}

export const PAY_STAGE: Record<PayStage, { label: string; text: string }> = {
  NOT_TRACKED: { label: "Not in the app", text: "Pay for this shift isn't handled through ShiftStarter, so it doesn't earn RxRewards." },
  WAITING_HOURS: { label: "Hours to confirm", text: "The pharmacy is confirming your hours." },
  IN_REVIEW: { label: "In review", text: "The pharmacy questioned the hours. ShiftStarter is reviewing them." },
  PROCESSING: { label: "Processing", text: "Your hours are confirmed. We're waiting for the pharmacy's payment." },
  RECEIVED: { label: "On its way", text: "The pharmacy has paid. Your pay is next." },
  PAID: { label: "Paid", text: "Sent to your payout account." },
  NO_PAYMENT: { label: "No payment", text: "ShiftStarter reviewed the hours and no payment is being made." },
  REVERSED: { label: "Reversed", text: "The pharmacy's payment was refunded, so this pay was reversed." },
};

export function openDirections(b: Booking): void {
  const l = b.shift.location;
  const place = encodeURIComponent([l.addressLine1, l.city, l.state, l.postalCode].filter(Boolean).join(", "));
  void Linking.openURL(
    Platform.OS === "ios"
      ? `https://maps.apple.com/?daddr=${place}`
      : `https://www.google.com/maps/dir/?api=1&destination=${place}`,
  );
}
