import { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { MessageCircle } from "lucide-react-native";
import { EmptyPanel, PageTitle, SkeletonCards } from "../../../src/components/kit";
import { Text } from "../../../src/components/Text";
import { Button, ErrorBanner } from "../../../src/components/ui";
import { WorkerScreen } from "../../../src/components/WorkerScreen";
import { useAuth } from "../../../src/contexts/AuthContext";
import { apiErrorText } from "../../../src/lib/api";
import { cachedGet } from "../../../src/lib/cache";
import { formatDate, relativeTime, type ConversationSummary } from "../../../src/lib/marketplace";
import { colors } from "../../../src/theme/colors";

/** One conversation for each booking, latest first. */
export default function MessagesScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const userId = user?.id;
  const [items, setItems] = useState<ConversationSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const { data } = await cachedGet<{ conversations: ConversationSummary[] }>(userId, "/conversations?scope=worker");
      setItems(data.conversations);
      setError(null);
    } catch (err) {
      setError(apiErrorText(err));
    }
  }, [userId]);

  return (
    <WorkerScreen onRefresh={load}>
      <PageTitle title="Messages" sub="One conversation for each booking." />
      {error ? <ErrorBanner message={error} /> : null}
      {items === null ? (
        error ? null : (
          <SkeletonCards />
        )
      ) : items.length === 0 ? (
        <EmptyPanel icon={MessageCircle} title="No messages yet" text="Open one of your bookings to write to the pharmacy.">
          <Button title="My schedule" onPress={() => router.navigate("/(worker)/(tabs)/schedule")} />
        </EmptyPanel>
      ) : (
        <View>
          {items.map((c) => (
            <Pressable
              key={c.bookingId}
              accessibilityRole="button"
              accessibilityLabel={`${c.title}, ${formatDate(c.shiftDate)}${c.unread > 0 ? `, ${c.unread} unread` : ""}`}
              onPress={() => router.push({ pathname: "/(worker)/messages/[id]", params: { id: c.bookingId } })}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View style={styles.flex}>
                <Text style={styles.title} numberOfLines={1}>
                  {c.title}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {formatDate(c.shiftDate)} · {c.shiftTitle}
                </Text>
                <Text style={[styles.last, c.unread > 0 && styles.unreadText]} numberOfLines={1}>
                  {c.lastMessage.mine ? "You: " : ""}
                  {c.lastMessage.body}
                </Text>
              </View>
              <View style={styles.side}>
                <Text style={styles.meta}>{relativeTime(c.lastMessage.createdAt)}</Text>
                {c.unread > 0 ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{c.unread}</Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </WorkerScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  row: { flexDirection: "row", gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line },
  title: { fontSize: 16, fontWeight: "700", color: colors.ink },
  meta: { fontSize: 13, lineHeight: 19, color: colors.muted },
  last: { fontSize: 14.5, lineHeight: 21, color: colors.muted, marginTop: 2 },
  unreadText: { color: colors.ink, fontWeight: "700" },
  side: { alignItems: "flex-end", gap: 6 },
  badge: { minWidth: 24, borderRadius: 12, paddingHorizontal: 7, paddingVertical: 3, backgroundColor: colors.red, alignItems: "center" },
  badgeText: { color: colors.white, fontSize: 12.5, fontWeight: "800" },
});
