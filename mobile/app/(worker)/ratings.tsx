import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Star } from "lucide-react-native";
import { EmptyPanel, Heading, PageTitle, Panel, SkeletonCards } from "../../src/components/kit";
import { Ring } from "../../src/components/Ring";
import { Text } from "../../src/components/Text";
import { Button, ErrorBanner } from "../../src/components/ui";
import { WorkerScreen } from "../../src/components/WorkerScreen";
import { useAuth } from "../../src/contexts/AuthContext";
import { apiErrorText } from "../../src/lib/api";
import { cachedGet } from "../../src/lib/cache";
import { formatDate, type ReviewList } from "../../src/lib/marketplace";
import { colors } from "../../src/theme/colors";

/** Mockup 28. Left out: completion and on-time rates, "You see shifts first" and appeals (M5). */
export default function RatingsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const userId = user?.id;
  const [data, setData] = useState<ReviewList | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      setData((await cachedGet<ReviewList>(userId, "/workers/me/reviews")).data);
      setError(null);
    } catch (err) {
      setError(apiErrorText(err));
    }
  }, [userId]);

  return (
    <WorkerScreen onRefresh={load}>
      <PageTitle title="Ratings" sub="Pharmacies rate you 1 to 5 stars after a completed shift." />
      {error ? <ErrorBanner message={error} /> : null}
      {!data ? (
        error ? null : (
          <SkeletonCards count={2} />
        )
      ) : data.average === null ? (
        <EmptyPanel icon={Star} title="No ratings yet" text="Your ratings show here once a pharmacy rates a shift you finished." />
      ) : (
        <>
          <Panel>
            <Ring
              size={116}
              value={data.average.toFixed(1)}
              label="Rating"
              note={`${data.count} rating${data.count === 1 ? "" : "s"}`}
              progress={data.average / 5}
            />
          </Panel>
          <Heading>Recent ratings</Heading>
          <View>
            {data.reviews.map((r) => (
              <View key={r.id} style={styles.row} accessible accessibilityLabel={`${r.from}, ${r.rating} out of 5 stars. ${r.comment ?? ""}`}>
                <View style={styles.flex}>
                  <Text style={styles.title}>{r.from}</Text>
                  <Text style={styles.meta}>
                    {formatDate(r.shiftDate)}
                    {r.comment ? ` · “${r.comment}”` : ""}
                  </Text>
                </View>
                <Text style={styles.score}>{r.rating}</Text>
                <Star size={18} color={colors.ink} fill={colors.ink} />
              </View>
            ))}
          </View>
        </>
      )}
      <Button title="See all my numbers" variant="secondary" onPress={() => router.push("/(worker)/numbers")} />
    </WorkerScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line },
  title: { fontSize: 16, fontWeight: "700", color: colors.ink },
  meta: { fontSize: 14, lineHeight: 20, color: colors.muted },
  score: { fontSize: 17, fontWeight: "800", color: colors.ink, marginLeft: 8 },
});
