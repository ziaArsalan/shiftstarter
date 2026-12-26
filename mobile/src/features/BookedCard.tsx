import { Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Check, Clock, Star, X } from "lucide-react-native";
import { Badge } from "../components/kit";
import { Text, useLargeText } from "../components/Text";
import { ChainLogo } from "../components/ui";
import { PAY_STAGE, totalPayCents } from "../lib/bookings";
import { bookingTerms, type Booking } from "../lib/marketplace";
import { dayLabel, dollarsFromCents, hoursLabel, rate, storeName, timeRange } from "../lib/shifts";
import { colors } from "../theme/colors";

/** One booking in a list: total pay first, rewards always on their own badge. Opens the booking. */
export function BookedCard({ b }: { b: Booking }) {
  const router = useRouter();
  const large = useLargeText();
  const terms = bookingTerms(b);
  const done = b.status === "COMPLETED";
  const closed = b.status === "CANCELLED" || b.status === "NO_SHOW";
  const pay = dollarsFromCents(totalPayCents(b));
  const received = b.review?.received?.rating;
  const when = done
    ? `${dayLabel(terms.startAt)} · ${hoursLabel(terms)} · ${rate(terms)}`
    : `${dayLabel(terms.startAt)} · ${timeRange(terms)}`;
  const status = done
    ? PAY_STAGE[b.payStage ?? "NOT_TRACKED"].label
    : { CONFIRMED: "Confirmed", CHECKED_IN: "On shift", CANCELLED: "Cancelled", NO_SHOW: "No-show", COMPLETED: "" }[b.status];
  const payText = closed ? null : <Text style={[styles.pay, large && styles.payBelow]}>{pay}</Text>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${storeName(b.shift)}, ${when}, ${pay}, ${status}${received ? `, rated ${received} of 5` : ""}`}
      onPress={() => router.push({ pathname: "/(worker)/booking/[id]", params: { id: b.id } })}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.top}>
        <ChainLogo chain={b.shift.chain} fallbackName={b.shift.organization.name} size={52} />
        <View style={styles.flex}>
          <Text style={styles.name}>{storeName(b.shift)}</Text>
          <Text style={styles.meta}>{when}</Text>
          <Text style={styles.meta}>{b.shift.location.city}</Text>
        </View>
        {large ? null : payText}
      </View>
      {large ? payText : null}
      <View style={styles.badges}>
        <Badge
          label={status}
          tone={closed ? "red" : done && b.payStage !== "PAID" ? "grey" : "blue"}
          icon={closed ? X : done && b.payStage !== "PAID" ? Clock : Check}
        />
        <RewardBadge b={b} />
        {received ? <Badge label={`Rated ${received} of 5`} tone="grey" icon={Star} /> : null}
      </View>
    </Pressable>
  );
}

function RewardBadge({ b }: { b: Booking }) {
  if (b.status === "CONFIRMED" || b.status === "CHECKED_IN") {
    return <Badge label={`+${dollarsFromCents(b.totalRewardCents)} RxRewards`} tone="goldTint" icon={Star} />;
  }
  if (b.reward?.status === "PENDING" || b.reward?.status === "AVAILABLE") {
    return (
      <Badge label={`+${dollarsFromCents(b.reward.cents)} RxRewards ${b.reward.status.toLowerCase()}`} tone="goldTint" icon={Star} />
    );
  }
  return b.reward?.status === "REVERSED" ? <Badge label="RxRewards reversed" tone="grey" icon={Star} /> : null;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.75 },
  card: { borderWidth: 1.5, borderColor: colors.line, borderRadius: 16, padding: 14, gap: 12, backgroundColor: colors.white },
  top: { flexDirection: "row", gap: 12, alignItems: "center" },
  name: { fontSize: 16, fontWeight: "700", color: colors.ink },
  meta: { fontSize: 13.5, lineHeight: 19, color: colors.muted },
  pay: { fontSize: 21, fontWeight: "800", letterSpacing: -0.4, color: colors.ink },
  payBelow: { alignSelf: "flex-end" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
});
