import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Star } from "lucide-react-native";
import { Banner, PageTitle, SkeletonCards } from "../../src/components/kit";
import { Ring } from "../../src/components/Ring";
import { Button, ErrorBanner, Segmented } from "../../src/components/ui";
import { WorkerScreen } from "../../src/components/WorkerScreen";
import { useWorkerData } from "../../src/contexts/WorkerDataContext";
import { formatCents } from "../../src/lib/marketplace";
import { dollarsFromCents } from "../../src/lib/shifts";
import { hoursText, shortDollars, useSummary, type Period } from "../../src/lib/summary";
import { colors } from "../../src/theme/colors";

/** Mockup 24. Left out: completion rate and "you see shifts first". */
export default function MyNumbersScreen() {
  const router = useRouter();
  const { rewards } = useWorkerData();
  const [period, setPeriod] = useState<Period>("month");
  const { summary: s, error, load } = useSummary(period);

  const acc = rewards?.account;
  const pending = (rewards?.pending ?? []).reduce((n, p) => n + p.amountCents, 0);
  const ahead = s ? s.waitingCents + s.processingCents : 0;
  const whole = (n: number) => (n > 0 ? 1 : 0);

  return (
    <WorkerScreen onRefresh={load}>
      <PageTitle title="My numbers" />
      <Segmented
        options={[
          { value: "week", label: "This week" },
          { value: "month", label: "This month" },
          { value: "all", label: "All time" },
        ]}
        value={period}
        onChange={setPeriod}
      />
      {error ? <ErrorBanner message={error} /> : null}
      {!s ? (
        error ? null : (
          <SkeletonCards count={2} />
        )
      ) : (
        <View style={styles.grid}>
          <Tile>
            <Ring
              size={104}
              value={String(s.completedShifts)}
              label="Shifts completed"
              note={`${s.bookedAhead} booked ahead`}
              progress={whole(s.completedShifts)}
            />
          </Tile>
          <Tile>
            <Ring
              size={104}
              value={hoursText(s.minutes)}
              label="Hours worked"
              note={s.averageRateCents === null ? "No shifts yet" : `Average ${dollarsFromCents(s.averageRateCents)}/hr`}
              progress={whole(s.minutes)}
            />
          </Tile>
          <Tile>
            <Ring
              size={104}
              value={shortDollars(s.earnedCents)}
              label="Earnings"
              note={ahead > 0 ? `${dollarsFromCents(ahead)} on its way` : s.paymentsEnabled ? "Pay only" : "Not started in the app"}
              progress={whole(s.earnedCents)}
            />
          </Tile>
          <Tile gold>
            <Ring
              size={104}
              tone="gold"
              value={dollarsFromCents(s.rewardsEarnedCents)}
              label="RxRewards earned"
              note={pending > 0 ? `${dollarsFromCents(pending)} pending` : "Separate from pay"}
              progress={whole(s.rewardsEarnedCents)}
            />
          </Tile>
        </View>
      )}
      {s?.rating && s.rating.average !== null ? (
        <Banner
          tone="blue"
          icon={Star}
          title={`Rated ${s.rating.average.toFixed(1)} out of 5`}
          onPress={() => router.push("/(worker)/ratings")}
        >
          {`From ${s.rating.count} rating${s.rating.count === 1 ? "" : "s"}, all time.`}
        </Banner>
      ) : null}
      {acc ? (
        <Banner
          tone="gold"
          title={
            acc.canRequestRedemption
              ? "You can redeem a gift card"
              : acc.heldCents > 0
                ? "Your gift card is being prepared"
                : `${formatCents(Math.max(0, acc.minRedeemCents - acc.availableCents))} to go in RxRewards`
          }
          onPress={() => router.navigate("/(worker)/(tabs)/rewards")}
        >
          {`Your Hub Wallet has ${formatCents(acc.availableCents)} available. Gift cards start at ${dollarsFromCents(acc.minRedeemCents)}.`}
        </Banner>
      ) : null}
      <Button title="Completed shifts" variant="secondary" onPress={() => router.push("/(worker)/history")} />
      <Button title="Earnings" variant="secondary" onPress={() => router.push("/(worker)/earnings")} />
    </WorkerScreen>
  );
}

function Tile({ children, gold }: { children: ReactNode; gold?: boolean }) {
  return <View style={[styles.tile, gold && styles.gold]}>{children}</View>;
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 },
  tile: { width: "48.3%", backgroundColor: colors.surface, borderRadius: 18, paddingVertical: 18, paddingHorizontal: 10 },
  gold: { backgroundColor: colors.goldTint },
});
