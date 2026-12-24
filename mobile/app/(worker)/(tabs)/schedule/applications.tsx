import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Bell, FileText } from "lucide-react-native";
import { BackButton, Banner, EmptyPanel, OfflineBanner, PageTitle, SkeletonCards, useTopInset } from "../../../../src/components/kit";
import { Button, Chip, ErrorBanner, ui } from "../../../../src/components/ui";
import { useWorkerData } from "../../../../src/contexts/WorkerDataContext";
import { ApplicationCard } from "../../../../src/features/ShiftCards";
import type { ApplicationStatus } from "../../../../src/lib/marketplace";
import { colors } from "../../../../src/theme/colors";

type Filter = "ALL" | "PENDING" | "ACCEPTED" | "CLOSED";

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "PENDING", label: "Pending" },
  { value: "ACCEPTED", label: "Confirmed" },
  { value: "CLOSED", label: "Closed" },
];

const matches = (f: Filter, s: ApplicationStatus) =>
  f === "ALL" || (f === "CLOSED" ? s !== "PENDING" && s !== "ACCEPTED" : s === f);

/** Applications tracker (mockup 12), keeping counter offers, change requests and withdraw. */
export default function ApplicationsScreen() {
  const router = useRouter();
  const top = useTopInset();
  const { applications, loading, offline, error, refresh } = useWorkerData();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const shown = applications.filter((a) => matches(filter, a.status));

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={[ui.content, { paddingTop: top }]}
      keyboardShouldPersistTaps="handled"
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
      <BackButton onPress={() => router.navigate("/(worker)/(tabs)/schedule")} />
      <PageTitle title="My applications" sub="Track every application. You'll always hear the outcome." />
      <View style={ui.wrap}>
        {FILTERS.map((f) => (
          <Chip key={f.value} label={f.label} selected={filter === f.value} onPress={() => setFilter(f.value)} />
        ))}
      </View>
      {offline ? <OfflineBanner /> : null}
      {error ? <ErrorBanner message={error} /> : null}
      {loading ? (
        <SkeletonCards />
      ) : shown.length > 0 ? (
        shown.map((a) => (
          <ApplicationCard
            key={a.id}
            a={a}
            onChanged={() => void refresh()}
            onViewBooking={() =>
              a.booking && router.push({ pathname: "/(worker)/booking/[id]", params: { id: a.booking.id } })
            }
          />
        ))
      ) : error ? null : (
        <EmptyPanel
          icon={FileText}
          title={applications.length === 0 ? "No applications yet" : "Nothing here"}
          text={applications.length === 0 ? "Apply for a shift and follow it from here." : "No applications with this status."}
        >
          <Button title="Find a shift" variant="secondary" onPress={() => router.navigate("/(worker)/(tabs)/shifts/find")} />
        </EmptyPanel>
      )}
      <Banner tone="blue" icon={Bell} title="Decisions come to you">
        We add an alert the moment a pharmacy confirms or closes an application.
      </Banner>
    </ScrollView>
  );
}
