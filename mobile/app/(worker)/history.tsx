import { useCallback, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { Calendar } from "lucide-react-native";
import { EmptyPanel, PageTitle, Panel, Row, SkeletonCards } from "../../src/components/kit";
import { Button, Chip, ErrorBanner } from "../../src/components/ui";
import { WorkerScreen } from "../../src/components/WorkerScreen";
import { useAuth } from "../../src/contexts/AuthContext";
import { BookedCard } from "../../src/features/BookedCard";
import { apiErrorText } from "../../src/lib/api";
import { totalPayCents } from "../../src/lib/bookings";
import { cachedGet } from "../../src/lib/cache";
import { bookingTerms, toLocalDateInput, type Booking } from "../../src/lib/marketplace";
import { dollarsFromCents, shiftHours } from "../../src/lib/shifts";

const PAGE = 100;
const monthName = new Intl.DateTimeFormat("en-CA", { month: "short", year: "numeric" });
const monthOf = (b: Booking) => toLocalDateInput(new Date(b.agreedStartAt)).slice(0, 7);

/** Mockup 25. Left out: ratings and the yearly export, which don't exist yet. */
export default function CompletedShiftsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const userId = user?.id;
  const [shifts, setShifts] = useState<Booking[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);

  // Totals cover every completed shift, so all pages are read.
  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const all: Booking[] = [];
      for (let page = 1; ; page++) {
        const { data } = await cachedGet<{ bookings: Booking[]; total: number }>(
          userId,
          `/bookings?scope=worker&status=COMPLETED&order=desc&pageSize=${PAGE}&page=${page}`,
        );
        all.push(...data.bookings);
        if (data.bookings.length < PAGE || all.length >= data.total) break;
      }
      setShifts(all);
      setError(null);
    } catch (err) {
      setError(apiErrorText(err));
    }
  }, [userId]);

  const months = [...new Set((shifts ?? []).map(monthOf))];
  const shown = (shifts ?? []).filter((b) => !month || monthOf(b) === month);
  const hours = Math.round(shown.reduce((n, b) => n + shiftHours(bookingTerms(b)), 0) * 100) / 100;
  // Money ShiftStarter isn't paying (or took back) is never counted as pay.
  const pay = shown
    .filter((b) => b.payStage !== "NOT_TRACKED" && b.payStage !== "NO_PAYMENT" && b.payStage !== "REVERSED")
    .reduce((n, b) => n + totalPayCents(b), 0);
  const rewards = shown.reduce((n, b) => n + (b.reward?.cents ?? 0), 0);

  return (
    <WorkerScreen onRefresh={load}>
      <PageTitle title="Completed shifts" />
      {error ? <ErrorBanner message={error} /> : null}
      {shifts === null ? (
        error ? null : (
          <SkeletonCards />
        )
      ) : shifts.length === 0 ? (
        <EmptyPanel icon={Calendar} title="No completed shifts yet" text="Every shift you finish shows here with its pay and RxRewards.">
          <Button title="Find a shift" onPress={() => router.navigate("/(worker)/(tabs)/shifts/find")} />
        </EmptyPanel>
      ) : (
        <>
          {months.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              <Chip label="All" selected={month === null} onPress={() => setMonth(null)} />
              {months.map((m) => (
                <Chip key={m} label={monthName.format(new Date(`${m}-15T12:00:00`))} selected={month === m} onPress={() => setMonth(m)} />
              ))}
            </ScrollView>
          ) : null}
          <Panel>
            <Row label="Shifts" value={String(shown.length)} />
            <Row label="Hours" value={String(hours)} />
            <Row label="Pay" value={dollarsFromCents(pay)} />
            <Row label="RxRewards, separate from pay" value={dollarsFromCents(rewards)} />
          </Panel>
          {shown.map((b) => (
            <BookedCard key={b.id} b={b} />
          ))}
        </>
      )}
    </WorkerScreen>
  );
}

const styles = StyleSheet.create({ chips: { gap: 8 } });
