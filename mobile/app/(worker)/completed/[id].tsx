import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Check } from "lucide-react-native";
import { Text } from "../../../src/components/Text";
import { Badge, Banner, PageTitle, SkeletonCards } from "../../../src/components/kit";
import { Button, ErrorBanner } from "../../../src/components/ui";
import { WorkerScreen } from "../../../src/components/WorkerScreen";
import { useWorkerData } from "../../../src/contexts/WorkerDataContext";
import { PAY_STAGE, rewardParts, totalPayCents, useBooking } from "../../../src/lib/bookings";
import { bookingTerms } from "../../../src/lib/marketplace";
import { dollarsFromCents, hoursLabel, storeName } from "../../../src/lib/shifts";
import { colors } from "../../../src/theme/colors";

/** Mockup 19: pay and RxRewards side by side, never added together. */
export default function ShiftCompletedScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { rewards } = useWorkerData();
  const { booking: b, error, load } = useBooking(id);

  // Until the fresh copy arrives, the shared list may still say "checked in".
  if (!b || b.status !== "COMPLETED") {
    return <WorkerScreen onRefresh={load}>{error ? <ErrorBanner message={error} /> : <SkeletonCards count={2} />}</WorkerScreen>;
  }
  const stage = b.payStage ?? "NOT_TRACKED";
  const tracked = stage !== "NOT_TRACKED";
  const earns = b.reward?.status === "PENDING" || b.reward?.status === "AVAILABLE";
  const params = { id: b.id };

  return (
    <WorkerScreen onRefresh={load}>
      <Badge label="Completed" tone="blue" icon={Check} />
      <PageTitle
        title={earns ? "Shift complete. It pays twice." : "Shift complete."}
        sub={`${storeName(b.shift)} · ${hoursLabel(bookingTerms(b))}. Here's what happens next.`}
      />
      <View style={styles.pair}>
        <View style={[styles.box, styles.payBox]}>
          <Text style={styles.payLabel}>Shift pay</Text>
          <Text style={styles.payAmount}>{dollarsFromCents(totalPayCents(b))}</Text>
          <Text style={styles.payText}>{PAY_STAGE[stage].label}</Text>
        </View>
        {earns ? (
          <View style={[styles.box, styles.rewardBox]}>
            <Text style={styles.rewardLabel}>RxRewards</Text>
            <Text style={styles.rewardAmount}>+{dollarsFromCents(b.reward!.cents)}</Text>
            <Text style={styles.rewardText}>{rewardParts(b)}</Text>
          </View>
        ) : null}
      </View>
      <Banner tone="blue" title="Your pay">
        {PAY_STAGE[stage].text}
      </Banner>
      {b.reward?.status === "PENDING" ? (
        <Banner
          tone="gold"
          title="Your RxRewards are pending"
          onPress={() => router.push({ pathname: "/(worker)/reward/[id]", params })}
        >
          {`Added once the pharmacy's payment goes through.${
            rewards ? ` Your Hub Wallet has ${dollarsFromCents(rewards.account.availableCents)} available now.` : ""
          }`}
        </Banner>
      ) : null}
      {tracked ? (
        <Button title="Track payment" onPress={() => router.push({ pathname: "/(worker)/payment/[id]", params })} />
      ) : null}
      <Button title="See completed shifts" variant="secondary" onPress={() => router.push("/(worker)/history")} />
      <Button title="Back to Schedule" variant="ghost" onPress={() => router.navigate("/(worker)/(tabs)/schedule")} />
    </WorkerScreen>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: "row", gap: 12 },
  box: { flex: 1, borderRadius: 18, padding: 16, gap: 4 },
  payBox: { backgroundColor: colors.ink },
  payLabel: { color: "#C9CCD3", fontSize: 13, fontWeight: "700" },
  payAmount: { color: colors.white, fontSize: 28, lineHeight: 36, fontWeight: "800" },
  payText: { color: "#E1E3E8", fontSize: 13 },
  rewardBox: { backgroundColor: colors.gold },
  rewardLabel: { color: colors.ink, fontSize: 13, fontWeight: "700" },
  rewardAmount: { color: colors.ink, fontSize: 28, lineHeight: 36, fontWeight: "800" },
  rewardText: { color: colors.ink, fontSize: 13 },
});
