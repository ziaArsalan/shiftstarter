import { useCallback, useState } from "react";
import { RefreshControl, ScrollView } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Calendar, FileText } from "lucide-react-native";
import { Banner, EmptyPanel, Heading, OfflineBanner, PageTitle, SkeletonCards, useTopInset } from "../../../../src/components/kit";
import { Button, ErrorBanner, ui } from "../../../../src/components/ui";
import { useWorkerData } from "../../../../src/contexts/WorkerDataContext";
import { BookingCard } from "../../../../src/features/ShiftCards";
import { colors } from "../../../../src/theme/colors";

/** Bookings, upcoming first. The calendar and shift-day screens (mockups 14-19) are phase 3. */
export default function ScheduleScreen() {
  const router = useRouter();
  const top = useTopInset();
  const { applications, bookings, loading, offline, error, refresh } = useWorkerData();
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const start = (b: (typeof bookings)[number]) => new Date(b.agreedStartAt).getTime();
  const isActive = (b: (typeof bookings)[number]) => b.status === "CONFIRMED" || b.status === "CHECKED_IN";
  const upcoming = bookings.filter(isActive).sort((a, b) => start(a) - start(b));
  const past = bookings.filter((b) => !isActive(b)).sort((a, b) => start(b) - start(a));
  const pending = applications.filter((a) => a.status === "PENDING").length;
  const offers = applications.filter(
    (a) => a.latestChangeRequest?.status === "OPEN" && a.latestChangeRequest.proposedBy === "ORGANIZATION",
  ).length;
  const card = (b: (typeof bookings)[number]) => <BookingCard key={b.id} b={b} onChanged={() => void refresh()} />;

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
      <PageTitle title="Schedule" sub="Your booked shifts, with the terms you agreed." />
      <Banner
        tone={offers > 0 ? "gold" : "blue"}
        icon={FileText}
        title="My applications"
        onPress={() => router.navigate("/(worker)/(tabs)/schedule/applications")}
      >
        {offers > 0
          ? `${offers} counter offer${offers === 1 ? " needs" : "s need"} your answer.`
          : pending > 0
            ? `${pending} waiting for a pharmacy.`
            : "See every application and its outcome."}
      </Banner>
      {offline ? <OfflineBanner /> : null}
      {error ? <ErrorBanner message={error} /> : null}
      {loading ? (
        <SkeletonCards />
      ) : (
        <>
          <Heading>Upcoming</Heading>
          {upcoming.length > 0 ? (
            upcoming.map(card)
          ) : error ? null : (
            <EmptyPanel icon={Calendar} title="Nothing booked" text="When a pharmacy confirms you, the shift shows here.">
              <Button title="Find a shift" variant="secondary" onPress={() => router.navigate("/(worker)/(tabs)/shifts/find")} />
            </EmptyPanel>
          )}
          {past.length > 0 ? <Heading>Past</Heading> : null}
          {past.map(card)}
        </>
      )}
    </ScrollView>
  );
}
