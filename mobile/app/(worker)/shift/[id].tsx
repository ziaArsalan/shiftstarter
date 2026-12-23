import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Clock } from "lucide-react-native";
import { Text } from "../../../src/components/Text";
import {
  BackButton,
  Badge,
  Banner,
  BottomBar,
  Bullets,
  Heading,
  Panel,
  Row,
  ShiftBadges,
  SkeletonCards,
  StoreHeader,
  TotalRow,
  useTopInset,
} from "../../../src/components/kit";
import { Button, ErrorBanner, ui } from "../../../src/components/ui";
import { useAuth } from "../../../src/contexts/AuthContext";
import { api, apiErrorText } from "../../../src/lib/api";
import {
  credentialLabel,
  WORKER_ROLE_LABELS,
  type Shift,
  type WorkerApplication,
} from "../../../src/lib/marketplace";
import {
  dayLabel,
  dollars,
  dollarsFromCents,
  hoursLabel,
  isEmergency,
  rate,
  shiftPay,
  startsIn,
  timeRange,
} from "../../../src/lib/shifts";
import { colors } from "../../../src/theme/colors";

/**
 * Shift detail (mockups 9 and 11, GET /shifts/:id). Same-day shifts get the
 * emergency look. The mockup's 48-hour cancellation terms, drive time and
 * "paid in 3 business days" are left out until they are confirmed.
 */
export default function ShiftDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const top = useTopInset();
  const { me } = useAuth();
  const [shift, setShift] = useState<Shift | null>(null);
  const [mine, setMine] = useState<WorkerApplication | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (mode: "initial" | "refresh") => {
      if (!id) return;
      if (mode === "refresh") setRefreshing(true);
      try {
        const [s, apps] = await Promise.all([
          api<{ shift: Shift }>(`/shifts/${encodeURIComponent(id)}`),
          // Same call the web detail page makes to show "Your application".
          api<{ applications: WorkerApplication[] }>("/workers/me/applications?pageSize=100"),
        ]);
        setShift(s.shift);
        setMine(apps.applications.find((a) => a.shiftId === s.shift.id && a.status !== "WITHDRAWN") ?? null);
        setError(null);
      } catch (err) {
        setError(apiErrorText(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id],
  );

  useFocusEffect(
    useCallback(() => {
      void load("initial");
    }, [load]),
  );

  if (!shift) {
    return (
      <View style={[ui.screen, ui.content, { paddingTop: top }]}>
        <BackButton />
        {loading ? <SkeletonCards count={2} /> : <ErrorBanner message={error ?? "This shift isn't available."} />}
      </View>
    );
  }

  const emergency = isEmergency(shift);
  const soon = emergency ? startsIn(shift.startAt) : null;
  const pay = dollars(shiftPay(shift));
  const base = dollarsFromCents(shift.baseRewardCents);
  const reward = dollarsFromCents(shift.totalRewardCents);
  const verified = me?.worker?.registrationStatus === "VERIFIED";
  const role = WORKER_ROLE_LABELS[shift.roleRequired];
  const onSite = [shift.assistantOnSite && "assistant", shift.technicianOnSite && "technician"].filter(Boolean);
  const needs = [
    `Role: ${role}`,
    ...(shift.requiredCredentials.length > 0
      ? [`Documents: ${shift.requiredCredentials.map(credentialLabel).join(", ")}`]
      : []),
    ...((shift.requiredSoftware ?? []).length > 0 ? [`Software: ${shift.requiredSoftware!.map(words).join(", ")}`] : []),
    ...((shift.requiredSkills ?? []).length > 0 ? [`Skills: ${shift.requiredSkills!.map(words).join(", ")}`] : []),
    ...((shift.preferredLanguages ?? []).length > 0
      ? [`Languages preferred: ${shift.preferredLanguages!.map(words).join(", ")}`]
      : []),
    onSite.length > 0 ? `On site with you: ${onSite.join(" and ")}` : "No assistant or technician on site",
  ];

  return (
    <View style={ui.screen}>
      <ScrollView
        contentContainerStyle={[ui.content, { paddingTop: top }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load("refresh")} tintColor={colors.ink} />}
      >
        <BackButton />
        {error && <ErrorBanner message={error} />}
        <StoreHeader
          shift={shift}
          sub={`${shift.location.addressLine1}, ${shift.location.city}, ${shift.location.state}${
            shift.distanceKm !== null ? ` · ${shift.distanceKm} km` : ""
          }`}
        />
        <Text style={styles.title} accessibilityRole="header">
          {role}
          {"\n"}
          {dayLabel(shift.startAt)} · {timeRange(shift)}
        </Text>
        <ShiftBadges shift={shift} />

        <Panel>
          <Row label="Hourly rate" value={`${rate(shift)} × ${hoursLabel(shift)}`} />
          <Row label="Your fees" value="$0" />
          <TotalRow label="Shift pay" value={pay} />
          {shift.commuteReimbursementCents > 0 && (
            <Row label="Commute, round trip" value={`+${dollarsFromCents(shift.commuteReimbursementCents)}`} />
          )}
          {shift.accommodationReimbursementCents > 0 && (
            <Row label="Accommodation" value={`+${dollarsFromCents(shift.accommodationReimbursementCents)}`} />
          )}
          <Text style={ui.small}>Your pay is rate × hours. Boosts are extra RxRewards, not extra pay.</Text>
        </Panel>

        {shift.totalRewardCents > 0 && (
          <Banner tone="gold" title={`Plus ${reward} RxRewards`}>
            {shift.rewardBoostCents > 0
              ? `${base} for completing the shift, plus a ${dollarsFromCents(shift.rewardBoostCents)} boost from the pharmacy. `
              : "For completing the shift. "}
            Added once the shift is complete and the pharmacy&apos;s payment goes through.
          </Banner>
        )}
        {soon && (
          <Banner tone="red" icon={Clock} title={soon}>
            Applications close once it&apos;s filled, or at the start time.
          </Banner>
        )}

        <Heading>What the pharmacy needs</Heading>
        <Bullets items={needs} />
        {shift.description ? (
          <>
            <Heading>About this shift</Heading>
            <Text style={styles.text}>{shift.description}</Text>
          </>
        ) : null}

        {!mine && !shift.assignable && (
          <View style={styles.gap}>
            <Badge label={shift.status === "FILLED" ? "Filled" : "Closed"} tone="grey" />
            <Text style={styles.text}>This shift is no longer open. Similar open shifts are in your list.</Text>
          </View>
        )}
        {!mine && shift.assignable && !verified && (
          <Banner tone="blue" title="You can apply once you're verified">
            Finish your registration on the Shift Starter website, or wait for our team to review it.
          </Banner>
        )}
      </ScrollView>

      {mine ? (
        <BottomBar note="You've applied for this shift.">
          <Button
            title="View my application"
            onPress={() => router.push({ pathname: "/(worker)/application/[id]", params: { id: mine.id } })}
            style={styles.cta}
          />
        </BottomBar>
      ) : shift.assignable ? (
        <BottomBar note={`${pay} pay + ${reward} RxRewards · No fee to apply`}>
          <Button
            title={emergency ? "Apply for this emergency shift" : "Apply for this shift"}
            variant={emergency ? "emergency" : "primary"}
            disabled={!verified}
            onPress={() => router.push({ pathname: "/(worker)/apply/[id]", params: { id: shift.id } })}
            style={styles.cta}
          />
        </BottomBar>
      ) : (
        <BottomBar>
          <Button title="See open shifts" variant="secondary" onPress={() => router.navigate("/(worker)/(tabs)/shifts/find")} style={styles.cta} />
        </BottomBar>
      )}
    </View>
  );
}

/** "BLISTER_PACK" -> "Blister pack" */
function words(v: string): string {
  const s = v.replace(/_/g, " ").toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const styles = StyleSheet.create({
  gap: { gap: 8 },
  title: { fontSize: 25, lineHeight: 32, fontWeight: "800", letterSpacing: -0.5, color: colors.ink },
  text: { fontSize: 15.5, lineHeight: 23, color: colors.muted },
  cta: { minHeight: 56 },
});
