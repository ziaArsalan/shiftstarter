import { useLocalSearchParams, useRouter } from "expo-router";
import { Clock, Star, Wallet } from "lucide-react-native";
import { Banner, PageTitle, Panel, SkeletonCards, StoreHeader, Timeline } from "../../../src/components/kit";
import { Button, ErrorBanner } from "../../../src/components/ui";
import { WorkerScreen } from "../../../src/components/WorkerScreen";
import { useWorkerData } from "../../../src/contexts/WorkerDataContext";
import { rewardParts, useBooking } from "../../../src/lib/bookings";
import { formatDate, formatDateTime } from "../../../src/lib/marketplace";
import { dollarsFromCents } from "../../../src/lib/shifts";

/** Mockup 21: why a completed shift's RxRewards aren't available yet. */
export default function PendingRewardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { rewards } = useWorkerData();
  const { booking: b, error, load } = useBooking(id);

  if (!b) {
    return <WorkerScreen onRefresh={load}>{error ? <ErrorBanner message={error} /> : <SkeletonCards count={2} />}</WorkerScreen>;
  }
  const amount = dollarsFromCents(b.reward?.cents || b.totalRewardCents);
  const wallet = () => router.navigate("/(worker)/(tabs)/rewards");
  if (b.reward?.status !== "PENDING") {
    const landed = b.reward?.status === "AVAILABLE";
    return (
      <WorkerScreen onRefresh={load}>
        <PageTitle
          eyebrow="RxRewards"
          title={landed ? `${amount} is in your Hub Wallet` : "No RxRewards are pending for this shift"}
        />
        <Button title="Open Hub Wallet" onPress={wallet} />
      </WorkerScreen>
    );
  }
  const confirmed = Boolean(b.payment?.confirmedAt);
  const acc = rewards?.account;
  return (
    <WorkerScreen onRefresh={load}>
      <PageTitle eyebrow="RxRewards pending" title={`${amount} is on its way`} sub="Here's when it lands in your Hub Wallet." />
      <Panel>
        <StoreHeader shift={b.shift} sub={`${formatDate(b.agreedStartAt)} · ${rewardParts(b)}`} />
      </Panel>
      <Timeline
        steps={[
          { title: "Shift completed", text: b.completedAt ? formatDateTime(b.completedAt) : "Done", state: "done", icon: Clock },
          {
            title: "Hours confirmed",
            text: confirmed
              ? formatDateTime(b.payment!.confirmedAt!)
              : b.payStage === "IN_REVIEW"
                ? "ShiftStarter is reviewing the hours."
                : `The pharmacy has until ${b.payment ? formatDateTime(b.payment.confirmBy) : "tomorrow"}, then they confirm automatically.`,
            state: confirmed ? "done" : "now",
            icon: Clock,
          },
          {
            title: "Pharmacy's payment goes through",
            text: "This is what releases your RxRewards.",
            state: confirmed ? "now" : "later",
            icon: Wallet,
          },
          {
            title: `${amount} becomes available`,
            text: acc ? `Gift cards start at ${dollarsFromCents(acc.minRedeemCents)}.` : "In your Hub Wallet.",
            state: "reward",
            icon: Star,
          },
        ]}
      />
      <Banner tone="gold" title="Only completed shifts earn">
        Applying or cancelling doesn&apos;t earn RxRewards. You choose when to redeem them.
      </Banner>
      <Button title="Back to Hub Wallet" onPress={wallet} />
      <Button
        title="Something wrong? Report it"
        variant="ghost"
        onPress={() => router.push({ pathname: "/(worker)/support", params: { bookingId: b.id, reason: "REWARDS_MISSING" } })}
      />
    </WorkerScreen>
  );
}
