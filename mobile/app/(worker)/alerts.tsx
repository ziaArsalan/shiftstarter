import { useCallback, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { Text } from "../../src/components/Text";
import { useFocusEffect, useRouter } from "expo-router";
import { api, apiErrorText } from "../../src/lib/api";
import {
  notificationTarget,
  relativeTime,
  type AppNotification,
  type NotificationList,
} from "../../src/lib/marketplace";
import { Button, EmptyState, ErrorBanner, Loading, ui } from "../../src/components/ui";
import { BackButton, PageTitle, useTopInset } from "../../src/components/kit";
import { colors } from "../../src/theme/colors";

const PAGE_SIZE = 20;

async function markRead(id: string) {
  await api(`/notifications/${id}/read`, { method: "PATCH" });
}

/**
 * In-app alerts: the same Notification rows the web shows (GET /notifications,
 * PATCH /notifications/:id/read). No push notifications in M3 — those need an
 * Expo dev build + EAS and are M4 — so the list refreshes when the tab is
 * opened and on pull-to-refresh.
 */
export default function WorkerAlertsScreen() {
  const router = useRouter();
  const top = useTopInset();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async (nextPage: number, onlyUnread: boolean, mode: "quiet" | "refresh" | "append") => {
    const mine = ++requestId.current;
    if (mode === "refresh") setRefreshing(true);
    if (mode === "append") setLoadingMore(true);
    try {
      const data = await api<NotificationList>(
        `/notifications?page=${nextPage}&pageSize=${PAGE_SIZE}&unreadOnly=${onlyUnread}`,
      );
      if (mine !== requestId.current) return;
      setItems((prev) =>
        mode === "append" ? [...prev, ...data.notifications.filter((n) => !prev.some((p) => p.id === n.id))] : data.notifications,
      );
      setUnreadCount(data.unreadCount);
      setTotal(data.total);
      setPage(nextPage);
      setError(null);
    } catch (err) {
      if (mine === requestId.current) setError(apiErrorText(err));
    } finally {
      if (mine === requestId.current) {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load(1, unreadOnly, "quiet");
    }, [load, unreadOnly]),
  );

  async function open(n: AppNotification) {
    if (!n.readAt) {
      const readAt = new Date().toISOString();
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, readAt } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
      await markRead(n.id).catch(() => undefined);
    }
    const target = notificationTarget(n);
    if (target.kind === "booked") {
      router.navigate("/(worker)/(tabs)/schedule");
    } else if (target.kind === "applications") {
      router.navigate("/(worker)/(tabs)/schedule/applications");
    } else if (target.kind === "shift") {
      router.push({ pathname: "/(worker)/shift/[id]", params: { id: target.shiftId } });
    }
  }

  async function markAllShown() {
    setMarkingAll(true);
    try {
      await Promise.all(items.filter((n) => !n.readAt).map((n) => markRead(n.id)));
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setMarkingAll(false);
      void load(1, unreadOnly, "quiet");
    }
  }

  const header = (
    <View style={styles.header}>
      <BackButton />
      <PageTitle title="Alerts" />
      <View style={ui.row}>
        <Text style={[ui.body, styles.flex]}>{unreadCount} unread</Text>
        <Button
          title={unreadOnly ? "Show all" : "Unread only"}
          variant="secondary"
          onPress={() => {
            setLoading(true);
            setUnreadOnly((v) => !v);
          }}
        />
        <Button
          title="Mark read"
          variant="secondary"
          onPress={() => void markAllShown()}
          loading={markingAll}
          disabled={!items.some((n) => !n.readAt)}
        />
      </View>
      {error && <ErrorBanner message={error} />}
    </View>
  );

  return (
    <FlatList
      style={ui.screen}
      contentContainerStyle={[styles.list, { paddingTop: top }]}
      data={loading ? [] : items}
      keyExtractor={(n) => n.id}
      ListHeaderComponent={header}
      renderItem={({ item }) => <AlertRow n={item} onPress={() => void open(item)} />}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      ListEmptyComponent={
        loading ? <Loading /> : <EmptyState>{unreadOnly ? "No unread alerts." : "No alerts yet."}</EmptyState>
      }
      ListFooterComponent={loadingMore ? <Loading /> : undefined}
      onEndReachedThreshold={0.4}
      onEndReached={() => {
        if (!loading && !loadingMore && items.length < total) void load(page + 1, unreadOnly, "append");
      }}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void load(1, unreadOnly, "refresh")} tintColor={colors.blue} />
      }
    />
  );
}

function AlertRow({ n, onPress }: { n: AppNotification; onPress: () => void }) {
  const unread = !n.readAt;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? "Unread: " : ""}${n.title}`}
      style={({ pressed }) => [styles.row, unread && styles.rowUnread, pressed && styles.rowPressed]}
    >
      <View style={[styles.dot, unread && styles.dotUnread]} />
      <View style={styles.flex}>
        <Text style={[styles.title, unread && styles.titleUnread]}>{n.title}</Text>
        {n.body ? <Text style={styles.body}>{n.body}</Text> : null}
        <Text style={ui.small}>{relativeTime(n.createdAt)}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { paddingHorizontal: 20, paddingBottom: 32 },
  header: { gap: 10, marginBottom: 12 },
  separator: { height: 1, backgroundColor: colors.gray[100] },
  row: { flexDirection: "row", gap: 10, padding: 12, backgroundColor: colors.white, borderRadius: 14 },
  rowUnread: { backgroundColor: colors.blueTint },
  rowPressed: { opacity: 0.8 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: "transparent" },
  dotUnread: { backgroundColor: colors.blue },
  title: { fontSize: 14, color: colors.gray[700] },
  titleUnread: { fontWeight: "700", color: colors.navy },
  body: { fontSize: 13, color: colors.gray[500], marginTop: 2 },
});
