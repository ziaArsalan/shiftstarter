import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Info, Wallet } from "lucide-react-native";
import { Banner, EmptyPanel, Heading, PageTitle, Panel, Row, SkeletonCards, TotalRow } from "../../src/components/kit";
import { Ring } from "../../src/components/Ring";
import { ErrorBanner } from "../../src/components/ui";
import { WorkerScreen } from "../../src/components/WorkerScreen";
import { useWorkerData } from "../../src/contexts/WorkerDataContext";
import { BookedCard } from "../../src/features/BookedCard";
import { PayoutSetup, usePayouts } from "../../src/features/PayoutSetup";
import { dollarsFromCents } from "../../src/lib/shifts";
import { hoursText, shortDollars, useSummary } from "../../src/lib/summary";

/** Mockup 23: pay only. RxRewards are linked, never added in. */
export default function EarningsScreen() {
  const router = useRouter();
  const { bookings, rewards } = useWorkerData();
  const all = useSummary("all");
  const month = useSummary("month");
  const { payouts, load: loadPayouts } = usePayouts();
  const [setupError, setSetupError] = useState<string | null>(null);
  const loadAll = all.load;
  const loadMonth = month.load;
  const load = useCallback(() => Promise.all([loadAll(), loadMonth(), loadPayouts()]), [loadAll, loadMonth, loadPayouts]);

  const s = all.summary;
  const error = all.error ?? month.error;
  const recent = bookings.filter((b) => b.status === "COMPLETED").slice(0, 5);
  const ahead = s ? s.waitingCents + s.processingCents : 0;

  return (
    <WorkerScreen onRefresh={load}>
      <PageTitle title="Earnings" sub="Your pay, kept completely separate from RxRewards." />
      {error ? <ErrorBanner message={error} /> : null}
      {setupError ? <ErrorBanner message={setupError} /> : null}
      {s && !s.paymentsEnabled ? (
        <Banner tone="blue" icon={Info} title="Pay through ShiftStarter hasn't started yet">
          Shifts you complete before it starts show here, but their pay isn&apos;t handled in the app.
        </Banner>
      ) : payouts?.enabled ? (
        <PayoutSetup payouts={payouts} onError={setSetupError} />
      ) : null}
      {!s || !month.summary ? (
        error ? null : (
          <SkeletonCards count={2} />
        )
      ) : (
        <>
          <View style={styles.rings}>
            <Ring value={shortDollars(ahead)} label="On its way" progress={ahead > 0 ? 1 : 0} />
            <Ring value={hoursText(month.summary.minutes)} label="Hours this month" progress={month.summary.minutes > 0 ? 1 : 0} />
            <Ring
              value={s.averageRateCents === null ? "–" : dollarsFromCents(s.averageRateCents)}
              label="Average per hour"
              progress={s.averageRateCents === null ? 0 : 1}
            />
            <Ring value="$0" label="Your fees" progress={0} />
          </View>
          <Panel>
            <Row label="Waiting for hours to be confirmed" value={dollarsFromCents(s.waitingCents)} />
            <Row label="Processing" value={dollarsFromCents(s.processingCents)} />
            <Row label="Paid" value={dollarsFromCents(s.paidCents)} />
            <TotalRow label="Total" value={dollarsFromCents(s.earnedCents)} />
          </Panel>
          <Heading action={recent.length > 0 ? { label: "See all", onPress: () => router.push("/(worker)/history") } : undefined}>
            Recent shifts
          </Heading>
          {recent.length > 0 ? (
            recent.map((b) => <BookedCard key={b.id} b={b} />)
          ) : (
            <EmptyPanel icon={Wallet} title="No earnings yet" text="Your pay shows here after your first completed shift." />
          )}
        </>
      )}
      {rewards ? (
        <Banner tone="gold" title="RxRewards live in your Hub Wallet" onPress={() => router.navigate("/(worker)/(tabs)/rewards")}>
          {`${dollarsFromCents(rewards.account.availableCents)} available. Redeem from ${dollarsFromCents(rewards.account.minRedeemCents)} for a gift card.`}
        </Banner>
      ) : null}
    </WorkerScreen>
  );
}

const styles = StyleSheet.create({ rings: { flexDirection: "row", gap: 4 } });
