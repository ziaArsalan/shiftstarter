import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Bell, Calendar, Check, Clock, FileText, MapPin, Star, Wallet, X } from "lucide-react-native";
import {
  BackButton,
  Badge,
  OfflineBanner,
  PageTitle,
  Panel,
  SkeletonCards,
  StoreHeader,
  Timeline,
  useTopInset,
  type Step,
} from "../../../src/components/kit";
import { Button, ErrorBanner, ui } from "../../../src/components/ui";
import { useWorkerData } from "../../../src/contexts/WorkerDataContext";
import { bookingTerms, formatDateTime, type Booking, type WorkerApplication } from "../../../src/lib/marketplace";
import { dayLabel, dollars, dollarsFromCents, rate, shiftPay, timeRange } from "../../../src/lib/shifts";
import { colors } from "../../../src/theme/colors";

/** Where an application stands, start to finish (mockup 13). Later steps show as upcoming. */
export default function ApplicationStatusScreen() {
  const { id, sent } = useLocalSearchParams<{ id: string; sent?: string }>();
  const router = useRouter();
  const top = useTopInset();
  const { applications, bookings, loading, offline, error, refresh } = useWorkerData();
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const a = applications.find((x) => x.id === id);
  if (!a) {
    return (
      <View style={[ui.screen, ui.content, { paddingTop: top }]}>
        <BackButton />
        {loading ? <SkeletonCards count={2} /> : <ErrorBanner message={error ?? "We couldn't find this application."} />}
      </View>
    );
  }

  const booking = bookings.find((b) => b.applicationId === a.id) ?? null;
  const terms = booking ? bookingTerms(booking) : a.shift;
  const day = dayLabel(terms.startAt);
  const view = headline(a, booking, Boolean(sent), day.replace(/^To/, "to"));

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
      <View style={styles.between}>
        <BackButton onPress={() => router.navigate("/(worker)/(tabs)/schedule/applications")} />
        {sent && a.status === "PENDING" ? <Badge label="Pharmacy notified" tone="blue" icon={Bell} /> : null}
      </View>
      {offline ? <OfflineBanner /> : null}
      <View style={[styles.mark, view.bad && styles.markBad]}>
        {view.bad ? (
          <X size={32} color={colors.red} />
        ) : a.status === "PENDING" && !sent ? (
          <Clock size={32} color={colors.white} />
        ) : (
          <Check size={34} color={colors.white} strokeWidth={2.6} />
        )}
      </View>
      <PageTitle title={view.title} sub={view.text} />
      <Panel style={styles.gap}>
        <StoreHeader
          shift={a.shift}
          sub={`${!booking && a.hasOpenChangeRequest ? "Posted: " : ""}${day} · ${timeRange(terms)} · ${rate(terms)} · ${dollars(shiftPay(terms))} + ${dollarsFromCents(
            booking?.totalRewardCents ?? a.shift.totalRewardCents,
          )} RxRewards`}
        />
        <View style={styles.rule} />
        <Timeline steps={stepsFor(a, booking)} />
      </Panel>
      {a.hasOpenChangeRequest ? (
        <Button
          title={a.latestChangeRequest?.proposedBy === "ORGANIZATION" ? "Answer the counter offer" : "See the terms you proposed"}
          onPress={() => router.navigate("/(worker)/(tabs)/schedule/applications")}
        />
      ) : null}
      {booking ? (
        <Button
          title="View booking"
          onPress={() => router.push({ pathname: "/(worker)/booking/[id]", params: { id: booking.id } })}
        />
      ) : null}
      <Button title="Browse more shifts" variant="secondary" onPress={() => router.navigate("/(worker)/(tabs)/shifts/find")} />
    </ScrollView>
  );
}

function headline(a: WorkerApplication, b: Booking | null, sent: boolean, day: string) {
  const store = a.shift.chain?.name ?? a.shift.organization.name;
  if (b?.status === "CANCELLED") return { title: "Booking cancelled", text: `The ${day} shift at ${store} was cancelled.`, bad: true };
  if (b?.status === "NO_SHOW") return { title: "Marked as a no-show", text: `${store} reported that this shift wasn't worked.`, bad: true };
  if (b?.status === "COMPLETED") return { title: "Shift completed", text: `Thanks for covering ${store}.`, bad: false };
  if (b || a.status === "ACCEPTED") return { title: "You're booked", text: `${store} confirmed you for ${day}.`, bad: false };
  if (a.status === "REJECTED") return { title: "Not selected", text: `${store} chose not to go ahead with your application.`, bad: true };
  if (a.status === "VOIDED") return { title: "Shift closed", text: "It was filled by someone else or cancelled.", bad: true };
  if (a.status === "WITHDRAWN") return { title: "Application withdrawn", text: "You withdrew before the pharmacy decided.", bad: true };
  return {
    title: sent ? "Application sent" : "Pharmacy reviewing",
    text: `${store} is reviewing applicants for ${day}. Here's exactly where things stand.`,
    bad: false,
  };
}

function stepsFor(a: WorkerApplication, b: Booking | null): Step[] {
  const applied: Step = { title: "Applied", text: formatDateTime(a.appliedAt), state: "done", icon: FileText };
  const closed = a.status === "REJECTED" || a.status === "VOIDED" || a.status === "WITHDRAWN";
  if (closed) {
    const title = a.status === "REJECTED" ? "Not selected" : a.status === "VOIDED" ? "Shift closed" : "Withdrawn";
    return [applied, { title, text: a.decidedAt ? formatDateTime(a.decidedAt) : "This application is closed.", state: "stopped", icon: X }];
  }
  const booked = b !== null || a.status === "ACCEPTED";
  if (b?.status === "CANCELLED" || b?.status === "NO_SHOW") {
    return [
      applied,
      { title: "Confirmed", text: formatDateTime(b.confirmedAt), state: "done", icon: Calendar },
      {
        title: b.status === "CANCELLED" ? "Cancelled" : "No-show",
        text: b.cancelledAt ? formatDateTime(b.cancelledAt) : "This booking is closed.",
        state: "stopped",
        icon: X,
      },
    ];
  }
  const worked = b?.status === "COMPLETED";
  const reward = dollarsFromCents(b?.totalRewardCents ?? a.shift.totalRewardCents);
  return [
    applied,
    {
      title: "Pharmacy reviewing",
      text: booked ? "Decision made." : "You'll hear back either way.",
      state: booked ? "done" : "now",
      icon: Clock,
    },
    {
      title: "Confirmed and in your schedule",
      text: b ? formatDateTime(b.confirmedAt) : "It moves to Schedule once the pharmacy confirms.",
      state: booked ? "done" : "later",
      icon: Calendar,
    },
    {
      title: "Check in and check out",
      text: worked
        ? "Shift completed."
        : b?.checkedInAt
          ? `Checked in ${formatDateTime(b.checkedInAt)}`
          : "Check-in opens an hour before the start.",
      state: worked ? "done" : booked ? "now" : "later",
      icon: MapPin,
    },
    {
      title: "Paid",
      text:
        !b && a.hasOpenChangeRequest
          ? "The pay you both agree on, after the shift is complete."
          : `${dollars(shiftPay(b ? bookingTerms(b) : a.shift))}, after the shift is complete.`,
      state: "later",
      icon: Wallet,
    },
    {
      title: `RxRewards, ${reward}`,
      text: "Added once the shift is complete and the pharmacy's payment goes through.",
      state: "reward",
      icon: Star,
    },
  ];
}

const styles = StyleSheet.create({
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  gap: { gap: 14 },
  mark: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  markBad: { backgroundColor: colors.redTint },
  rule: { height: 1, backgroundColor: colors.line },
});
