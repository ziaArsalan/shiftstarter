import { useCallback, useState } from "react";
import { RefreshControl, ScrollView } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Zap } from "lucide-react-native";
import { Badge, EmptyPanel, PageTitle, ShiftCard, SkeletonCards, useTopInset } from "../../../src/components/kit";
import { Button, ErrorBanner, ui } from "../../../src/components/ui";
import { api, apiErrorText } from "../../../src/lib/api";
import type { Shift, ShiftSearchResponse } from "../../../src/lib/marketplace";
import { endOfDayIn } from "../../../src/lib/shifts";
import { colors } from "../../../src/theme/colors";

/** Open shifts that start today (mockup 11, with a list because there can be several). */
export default function EmergencyScreen() {
  const router = useRouter();
  const top = useTopInset();
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const to = encodeURIComponent(endOfDayIn(0).toISOString());
      setShifts((await api<ShiftSearchResponse>(`/shifts?page=1&pageSize=50&to=${to}`)).shifts);
      setError(null);
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={[ui.content, { paddingTop: top }]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void load();
          }}
          tintColor={colors.red}
        />
      }
    >
      <Badge label="Emergency · today" tone="red" icon={Zap} />
      <PageTitle title="Cover needed today" sub="Same-day shifts for your role. Each one closes once it's filled, or when it starts." />
      {error ? <ErrorBanner message={error} /> : null}
      {loading ? (
        <SkeletonCards />
      ) : shifts.length > 0 ? (
        shifts.map((s) => (
          <ShiftCard
            key={s.id}
            shift={s}
            onPress={() => router.push({ pathname: "/(worker)/shift/[id]", params: { id: s.id } })}
          />
        ))
      ) : error ? null : (
        <EmptyPanel icon={Zap} title="No emergency shifts right now" text="Same-day shifts show here as soon as a pharmacy posts one.">
          <Button title="Browse all shifts" variant="secondary" onPress={() => router.navigate("/(worker)/(tabs)/shifts/find")} />
        </EmptyPanel>
      )}
    </ScrollView>
  );
}
