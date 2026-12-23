import { useCallback, useState } from "react";
import { Linking, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Star } from "lucide-react-native";
import { Text } from "../../../src/components/Text";
import { Banner, EmptyPanel, Heading, OfflineBanner, PageTitle, SkeletonCards, useTopInset } from "../../../src/components/kit";
import { Button, ui } from "../../../src/components/ui";
import { useWorkerData } from "../../../src/contexts/WorkerDataContext";
import { WEB_URL } from "../../../src/lib/config";
import { formatDate, formatCents } from "../../../src/lib/marketplace";
import { colors } from "../../../src/theme/colors";

const LINE_LABELS: Record<string, string> = {
  EARN: "Completed shift",
  BOOST: "Shift boost",
  SIGNUP_BONUS: "Signup bonus",
  REDEEM: "Gift card",
  REVERSAL: "Reversed",
  ADJUST: "Adjustment",
};

/** Balance and history from GET /rewards/worker. The full Hub Wallet, with redeeming in the app, is phase 3. */
export default function RewardsScreen() {
  const top = useTopInset();
  const { rewards, loading, offline, refresh } = useWorkerData();
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const acc = rewards?.account;
  const progress = acc && acc.minRedeemCents > 0 ? Math.min(1, acc.balanceCents / acc.minRedeemCents) : 0;
  const short = acc ? Math.max(0, acc.minRedeemCents - acc.balanceCents) : 0;

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={[ui.content, { paddingTop: top }]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void refresh().finally(() => setRefreshing(false));
          }}
          tintColor={colors.ink}
        />
      }
    >
      <PageTitle title="RxRewards" sub="Extra on top of your pay, and always separate from it." />
      {offline ? <OfflineBanner /> : null}
      {acc ? (
        <>
          <View style={styles.wallet}>
            <Text style={styles.walletLabel}>Available</Text>
            <Text style={styles.walletAmount}>{formatCents(acc.availableCents)}</Text>
            <View
              style={styles.track}
              accessible
              accessibilityLabel={`${formatCents(acc.balanceCents)} of the ${formatCents(acc.minRedeemCents)} minimum`}
            >
              <View style={[styles.fill, { width: `${progress * 100}%` }]} />
            </View>
            <Text style={styles.walletNote}>
              {acc.heldCents > 0
                ? `${formatCents(acc.heldCents)} is waiting in a gift card request.`
                : short > 0
                  ? `Earn ${formatCents(short)} more to reach the ${formatCents(acc.minRedeemCents)} minimum.`
                  : `You've reached the ${formatCents(acc.minRedeemCents)} minimum.`}
            </Text>
          </View>
          {acc.canRequestRedemption ? (
            <Button
              title="Redeem on the website"
              onPress={() => void Linking.openURL(`${WEB_URL}/worker/rewards`)}
              style={styles.cta}
            />
          ) : null}
        </>
      ) : loading ? (
        <SkeletonCards count={1} />
      ) : (
        <Banner tone="red" title="We couldn't load your RxRewards">
          Pull down to try again.
        </Banner>
      )}
      <Banner tone="gold" title="When you earn them">
        RxRewards are added once a shift is complete and the pharmacy&apos;s payment goes through.
      </Banner>
      {rewards ? (
        <>
          <Heading>History</Heading>
          {rewards.history.length === 0 ? (
            <EmptyPanel icon={Star} title="Nothing here yet" text="Completed, paid shifts show here." />
          ) : (
            rewards.history.map((l) => (
              <View key={l.id} style={styles.line}>
                <View style={styles.flex}>
                  <Text style={styles.lineTitle}>{LINE_LABELS[l.type] ?? "RxRewards"}</Text>
                  <Text style={ui.small}>{formatDate(l.createdAt)}</Text>
                </View>
                <Text style={styles.lineAmount}>
                  {l.amountCents > 0 ? "+" : ""}
                  {formatCents(l.amountCents)}
                </Text>
              </View>
            ))
          )}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wallet: { backgroundColor: colors.ink, borderRadius: 22, padding: 22, gap: 8 },
  walletLabel: { color: "#C9CCD3", fontSize: 14, fontWeight: "600" },
  walletAmount: { color: colors.white, fontSize: 40, fontWeight: "800", letterSpacing: -1 },
  track: { height: 8, borderRadius: 4, backgroundColor: "#33343B", overflow: "hidden", marginTop: 6 },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.gold },
  walletNote: { color: "#E1E3E8", fontSize: 13.5 },
  cta: { minHeight: 56 },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  lineTitle: { fontSize: 15, fontWeight: "600", color: colors.ink },
  lineAmount: { fontSize: 16, fontWeight: "800", color: colors.ink },
});
