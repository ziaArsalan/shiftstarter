import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Check, Gift, Minus, Star, Undo2, type LucideIcon } from "lucide-react-native";
import { Text } from "../../../src/components/Text";
import { Badge, Banner, EmptyPanel, Heading, PageTitle, Panel, Row, SkeletonCards } from "../../../src/components/kit";
import { Ring } from "../../../src/components/Ring";
import { Button, ErrorBanner, ui } from "../../../src/components/ui";
import { WorkerScreen } from "../../../src/components/WorkerScreen";
import { useWorkerData, type RewardLine, type RewardSummary } from "../../../src/contexts/WorkerDataContext";
import { api, apiErrorText } from "../../../src/lib/api";
import { formatCents, formatDate } from "../../../src/lib/marketplace";
import { dollarsFromCents } from "../../../src/lib/shifts";
import { colors } from "../../../src/theme/colors";

const LINES: Record<string, { title: string; icon: LucideIcon }> = {
  EARN: { title: "Completed shift", icon: Check },
  BOOST: { title: "Shift boost", icon: Star },
  SIGNUP_BONUS: { title: "Signup bonus", icon: Star },
  REDEEM: { title: "Gift card redeemed", icon: Gift },
  REVERSAL: { title: "Reversed", icon: Undo2 },
  ADJUST: { title: "Adjustment", icon: Minus },
};

/** Hub Wallet (mockups 22, 22b, 22c). Every amount and the minimum come from GET /rewards/worker. */
export default function HubWalletScreen() {
  const router = useRouter();
  const { rewards, loading, refresh } = useWorkerData();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [older, setOlder] = useState<RewardLine[]>([]);

  async function redeem() {
    setBusy(true);
    setError(null);
    try {
      await api("/rewards/worker/redemptions", { method: "POST" });
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  async function showOlder(pageSize: number) {
    setBusy(true);
    setError(null);
    try {
      const page = 2 + Math.floor(older.length / pageSize);
      const next = await api<RewardSummary>(`/rewards/worker?page=${page}`);
      setOlder((prev) => [...prev, ...next.history]);
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  const title = <PageTitle title="Hub Wallet" sub="RxRewards come on top of your pay, and are always separate from it." />;
  if (!rewards) {
    return (
      <WorkerScreen back={false}>
        {title}
        {loading ? (
          <SkeletonCards count={1} />
        ) : (
          <Banner tone="red" title="We couldn't load your RxRewards">
            Pull down to try again.
          </Banner>
        )}
      </WorkerScreen>
    );
  }

  const { account: acc, pending, totals, openRedemption: open } = rewards;
  const min = dollarsFromCents(acc.minRedeemCents);
  const available = formatCents(acc.availableCents);
  const pendingCents = pending.reduce((sum, p) => sum + p.amountCents, 0);
  const short = Math.max(0, acc.minRedeemCents - acc.availableCents);
  const progress = acc.minRedeemCents > 0 ? Math.min(1, Math.max(0, acc.availableCents / acc.minRedeemCents)) : 0;
  // A line can appear in both when something new lands between two reads.
  const lines = [...new Map([...rewards.history, ...older].map((l) => [l.id, l])).values()];

  const confirmRedeem = () =>
    Alert.alert(`Request a ${available} gift card?`, "This uses your whole available balance. A person processes each request, and we'll notify you when it's sent.", [
      { text: "Not now", style: "cancel" },
      { text: "Request gift card", onPress: () => void redeem() },
    ]);

  return (
    <WorkerScreen back={false}>
      {title}
      <View style={styles.wallet}>
        <View style={styles.between}>
          <Text style={styles.walletLabel}>Available</Text>
          <Badge label="RxRewards" tone="gold" icon={Star} />
        </View>
        <Text style={styles.walletAmount}>{available}</Text>
        {pending.length > 0 ? (
          <Text style={styles.walletNote}>
            +{formatCents(pendingCents)} pending from {pending.length} completed shift{pending.length === 1 ? "" : "s"}
          </Text>
        ) : null}
        <View style={styles.track} accessible accessibilityLabel={`${available} of the ${min} minimum`}>
          <View style={[styles.fill, { width: `${progress * 100}%` }]} />
        </View>
        <Text style={styles.walletNote}>
          {open ? "Your gift card is being prepared." : short > 0 ? `${formatCents(short)} to go until you can redeem at ${min}` : `Past the ${min} minimum`}
        </Text>
      </View>

      <View style={styles.rings}>
        <Ring value={dollarsFromCents(acc.availableCents)} label="Available" tone="gold" progress={progress} />
        <Ring value={dollarsFromCents(pendingCents)} label="Pending" tone="gold" progress={pendingCents > 0 ? 1 : 0} />
        <Ring value={dollarsFromCents(short)} label="To go" progress={progress} />
        <Ring value={dollarsFromCents(totals.earnedCents)} label="Lifetime" progress={totals.earnedCents > 0 ? 1 : 0} />
      </View>

      {error ? <ErrorBanner message={error} /> : null}
      {open ? (
        <Banner tone="gold" icon={Gift} title={`${formatCents(open.amountCents)} gift card requested`}>
          {`Requested ${formatDate(open.requestedAt)}. A person processes each one, and we'll notify you when it's sent.`}
        </Banner>
      ) : (
        <Button
          title={acc.canRequestRedemption ? `Redeem ${available} for a gift card` : `Redeem from ${min}`}
          variant="gold"
          disabled={!acc.canRequestRedemption}
          loading={busy}
          onPress={confirmRedeem}
          style={styles.cta}
        />
      )}
      <Text style={styles.fine}>
        RxRewards redeem for gift cards, not cash, and only when you ask. Pending RxRewards are added once the pharmacy&apos;s
        payment goes through.
      </Text>

      <Panel>
        <Row label="Lifetime earned" value={formatCents(totals.earnedCents)} />
        <Row label="Redeemed so far" value={formatCents(totals.redeemedCents)} />
        <Row label="Reversed" value={formatCents(totals.reversedCents)} />
        {totals.adjustedCents !== 0 ? <Row label="Adjustments" value={signed(totals.adjustedCents)} /> : null}
      </Panel>

      <Heading>History</Heading>
      {lines.length === 0 && pending.length === 0 ? (
        <EmptyPanel icon={Star} title="Nothing here yet" text="Completed, paid shifts show here." />
      ) : null}
      <View>
        {pending.map((p) => (
          <Line
            key={p.bookingId}
            icon={Star}
            gold
            title="Shift, pending"
            text={`${p.locationName} · ${formatDate(p.shiftDate)} · waiting for the pharmacy's payment`}
            amount={signed(p.amountCents)}
            onPress={() => router.push({ pathname: "/(worker)/reward/[id]", params: { id: p.bookingId } })}
          />
        ))}
        {lines.map((l) => {
          const look = LINES[l.type] ?? { title: "RxRewards", icon: Star };
          return (
            <Line
              key={l.id}
              icon={look.icon}
              title={look.title}
              text={[
                l.shift ? `${l.shift.locationName} · ${formatDate(l.shift.shiftDate)}` : formatDate(l.createdAt),
                l.type === "REVERSAL" ? l.reason : l.type === "ADJUST" ? l.note : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              amount={signed(l.amountCents)}
            />
          );
        })}
      </View>
      {lines.length < rewards.total ? (
        <Button title="Show older" variant="secondary" loading={busy} onPress={() => void showOlder(rewards.history.length)} />
      ) : null}
      <Button
        title="RxRewards look wrong? Get help"
        variant="ghost"
        onPress={() => router.push({ pathname: "/(worker)/support", params: { reason: "REWARDS_MISSING" } })}
      />
    </WorkerScreen>
  );
}

const signed = (cents: number) => `${cents > 0 ? "+" : cents < 0 ? "−" : ""}${formatCents(Math.abs(cents))}`;

function Line({
  icon: Icon,
  gold,
  title,
  text,
  amount,
  onPress,
}: {
  icon: LucideIcon;
  gold?: boolean;
  title: string;
  text: string;
  amount: string;
  onPress?: () => void;
}) {
  const body = (
    <>
      <View style={[styles.lineIcon, gold && styles.lineIconGold]}>
        <Icon size={19} color={colors.ink} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.lineTitle}>{title}</Text>
        <Text style={ui.small}>{text}</Text>
      </View>
      <Text style={styles.lineAmount}>{amount}</Text>
    </>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.line}>
      {body}
    </Pressable>
  ) : (
    <View style={styles.line}>{body}</View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  between: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" },
  wallet: { backgroundColor: colors.ink, borderRadius: 22, padding: 22, gap: 8 },
  walletLabel: { color: "#C9CCD3", fontSize: 14, fontWeight: "700" },
  walletAmount: { color: colors.white, fontSize: 40, lineHeight: 48, fontWeight: "800", letterSpacing: -1 },
  track: { height: 9, borderRadius: 5, backgroundColor: "#33343B", overflow: "hidden", marginTop: 6 },
  fill: { height: 9, borderRadius: 5, backgroundColor: colors.gold },
  walletNote: { color: "#E1E3E8", fontSize: 13.5 },
  rings: { flexDirection: "row", gap: 4 },
  cta: { minHeight: 56 },
  fine: { fontSize: 13.5, lineHeight: 20, color: colors.muted, textAlign: "center" },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  lineIcon: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  lineIconGold: { backgroundColor: colors.gold },
  lineTitle: { fontSize: 15, fontWeight: "700", color: colors.ink },
  lineAmount: { fontSize: 16, fontWeight: "800", color: colors.ink },
});
