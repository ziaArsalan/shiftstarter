import { useCallback, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { Text } from "../../src/components/Text";
import { useFocusEffect, useRouter } from "expo-router";
import { Bell, BriefcaseMedical, Check, CreditCard, FileText, MessageCircle, ShieldCheck, Star, X, type LucideIcon } from "lucide-react-native";
import { api, apiErrorText } from "../../src/lib/api";
import { useLiveRefresh } from "../../src/lib/useLiveRefresh";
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

/** Colour by meaning, as in mockup 27: red problems, gold rewards, blue good news. */
function lookOf(type: string): { icon: LucideIcon; bg: string; fg: string; plain?: boolean } {
  if (/CANCELLED|REJECTED|FAILED|DECLINED|REVERSED|VOIDED/.test(type)) return { icon: X, bg: colors.red, fg: colors.white };
  if (type === "SHIFT_POSTED") return { icon: BriefcaseMedical, bg: colors.blue, fg: colors.white };
  if (/^MESSAGE/.test(type)) return { icon: MessageCircle, bg: colors.blue, fg: colors.white };
  if (/^REVIEW/.test(type)) return { icon: Star, bg: colors.white, fg: colors.ink, plain: true };
  if (/^REWARD|^REDEMPTION/.test(type)) return { icon: Star, bg: colors.gold, fg: colors.ink };
  if (/^PAY|^HOURS/.test(type)) return { icon: CreditCard, bg: colors.white, fg: colors.ink, plain: true };
  if (/^REGISTRATION/.test(type)) return { icon: ShieldCheck, bg: colors.blue, fg: colors.white };
  if (/ASSIGNED|ACCEPTED|COMPLETED|CHECKED_IN/.test(type)) return { icon: Check, bg: colors.blue, fg: colors.white };
  if (/^APPLICATION|^CHANGE_REQUEST/.test(type)) return { icon: FileText, bg: colors.white, fg: colors.ink, plain: true };
  return { icon: Bell, bg: colors.white, fg: colors.ink, plain: true };
}

/**
 * In-app alerts: the same Notification rows the web shows (GET /notifications,
 * PATCH /notifications/:id/read). Push is M5, so the list refreshes when it is
 * opened, every 15 seconds while it shows, and on pull-to-refresh.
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
  // First page only, so a list the worker has scrolled further down never jumps back.
  useLiveRefresh(async () => {
    if (page > 1 || loading || refreshing || loadingMore || markingAll) return;
    await load(1, unreadOnly, "quiet");
  });

  async function open(n: AppNotification) {
    if (!n.readAt) {
      const readAt = new Date().toISOString();
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, readAt } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
      await markRead(n.id).catch(() => undefined);
    }
    const target = notificationTarget(n);
    if (target.kind === "booking") {
      router.push({ pathname: "/(worker)/booking/[id]", params: { id: target.bookingId } });
    } else if (target.kind === "messages") {
      router.push({ pathname: "/(worker)/messages/[id]", params: { id: target.bookingId } });
    } else if (target.kind === "support") {
      router.push("/(worker)/support");
    } else if (target.kind === "wallet") {
      router.navigate("/(worker)/(tabs)/rewards");
    } else if (target.kind === "earnings") {
      router.push("/(worker)/earnings");
    } else if (target.kind === "applications") {
      router.navigate("/(worker)/(tabs)/schedule/applications");
    } else if (target.kind === "registration") {
      router.push("/(worker)/credentials");
    } else if (target.kind === "shift") {
      router.push({ pathname: "/(worker)/shift/[id]", params: { id: target.shiftId } });
    }
  }

  /** The API marks one at a time, so fetch what is unread (up to 100 per tap), not just what is on screen. */
  async function markAll() {
    setMarkingAll(true);
    try {
      const { notifications } = await api<NotificationList>("/notifications?page=1&pageSize=100&unreadOnly=true");
      for (let i = 0; i < notifications.length; i += 10) {
        await Promise.all(notifications.slice(i, i + 10).map((n) => markRead(n.id)));
      }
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
      <PageTitle title="Notifications" />
      <Text style={ui.body}>{unreadCount} unread</Text>
      <View style={styles.actions}>
        <Button
          title={unreadOnly ? "Show all" : "Unread only"}
          variant="secondary"
          onPress={() => {
            setLoading(true);
            setUnreadOnly((v) => !v);
          }}
        />
        {unreadCount > 0 ? (
          <Button title="Mark all read" variant="ghost" onPress={() => void markAll()} loading={markingAll} />
        ) : null}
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
        loading ? <Loading /> : <EmptyState>{unreadOnly ? "No unread notifications." : "No notifications yet."}</EmptyState>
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
  const look = lookOf(n.type);
  const Icon = look.icon;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? "Unread: " : ""}${n.title}`}
      style={({ pressed }) => [styles.row, unread && styles.rowUnread, pressed && styles.rowPressed]}
    >
      <View style={[styles.tile, { backgroundColor: look.bg }, look.plain && styles.tilePlain]}>
        <Icon size={20} color={look.fg} />
      </View>
      <View style={styles.flex}>
        <View style={styles.head}>
          <Text style={[styles.title, styles.titleFit]}>{n.title}</Text>
          <Text style={ui.small}>{relativeTime(n.createdAt)}</Text>
        </View>
        {n.body ? <Text style={styles.body}>{n.body}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  titleFit: { flexGrow: 1, flexShrink: 1, flexBasis: 190 },
  list: { paddingHorizontal: 20, paddingBottom: 32 },
  header: { gap: 10, marginBottom: 12 },
  separator: { height: 4 },
  row: { flexDirection: "row", gap: 10, padding: 12, backgroundColor: colors.white, borderRadius: 14 },
  rowUnread: { backgroundColor: colors.blueTint },
  rowPressed: { opacity: 0.8 },
  tile: { width: 46, height: 46, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  tilePlain: { borderWidth: 1.5, borderColor: colors.line },
  head: { flexDirection: "row", flexWrap: "wrap", columnGap: 10 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  title: { fontSize: 15.5, lineHeight: 21, fontWeight: "700", color: colors.ink },
  body: { fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 2 },
});
