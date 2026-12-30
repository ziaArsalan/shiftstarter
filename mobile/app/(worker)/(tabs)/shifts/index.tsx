import { useCallback, useState, type ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import {
  Bell,
  BriefcaseMedical,
  ChartColumn,
  Calendar,
  ChevronRight,
  FileText,
  MapPin,
  Search,
  Star,
  User,
  Wallet,
  Zap,
  type LucideIcon,
} from "lucide-react-native";
import { Text } from "../../../../src/components/Text";
import { useLiveRefresh } from "../../../../src/lib/useLiveRefresh";
import {
  Banner,
  EmptyPanel,
  Heading,
  LogoTile,
  OfflineBanner,
  PageTitle,
  ShiftCard,
  SkeletonCards,
  useTopInset,
} from "../../../../src/components/kit";
import { Button, ErrorBanner, ui } from "../../../../src/components/ui";
import { useAuth } from "../../../../src/contexts/AuthContext";
import { useWorkerData } from "../../../../src/contexts/WorkerDataContext";
import { api, apiErrorText } from "../../../../src/lib/api";
import { canEditRegistration, isUnderReview } from "../../../../src/lib/registration";
import type { Shift, ShiftSearchResponse } from "../../../../src/lib/marketplace";
import { dollarsFromCents, initials } from "../../../../src/lib/shifts";
import { colors } from "../../../../src/theme/colors";

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/**
 * Worker home (mockup 7). Left out until their data exists: the map (shift
 * coordinates) and "Available today" (no stored setting).
 */
export default function HomeScreen() {
  const router = useRouter();
  const top = useTopInset();
  const { me } = useAuth();
  const { applications, bookings, rewards, emergencyCount, unread, offline, refresh } = useWorkerData();
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<ShiftSearchResponse>("/shifts?page=1&pageSize=3");
      setShifts(data.shifts);
      setError(null);
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      void refresh();
    }, [load, refresh]),
  );
  useLiveRefresh(async () => setShifts((await api<ShiftSearchResponse>("/shifts?page=1&pageSize=3")).shifts));

  const worker = me?.worker;
  const name = me?.profile?.fullName?.trim() ?? "";
  const city = [worker?.city, worker?.state].filter(Boolean).join(", ");
  const pending = applications.filter((a) => a.status === "PENDING").length;
  const booked = bookings.filter((b) => b.status === "CONFIRMED" || b.status === "CHECKED_IN").length;
  const balance = rewards?.account.availableCents;
  const find = () => router.push("/(worker)/(tabs)/shifts/find");

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={[ui.content, { paddingTop: top }]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void Promise.all([load(), refresh()]).finally(() => setRefreshing(false));
          }}
          tintColor={colors.ink}
        />
      }
    >
      <View style={styles.bar}>
        <LogoTile />
        <Text style={styles.barCity} numberOfLines={1}>
          {worker?.city ?? "Shift Starter"}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={unread > 0 ? `Alerts, ${unread} unread` : "Alerts"}
          onPress={() => router.push("/(worker)/alerts")}
          style={styles.bell}
        >
          <Bell size={21} color={colors.white} />
          {unread > 0 ? (
            <View style={styles.count}>
              <Text fixed style={styles.countText}>{unread > 99 ? "99+" : unread}</Text>
            </View>
          ) : null}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Profile"
          onPress={() => router.navigate("/(worker)/(tabs)/profile")}
          style={styles.avatar}
        >
          {name ? <Text fixed style={styles.avatarText}>{initials(name)}</Text> : <User size={20} color={colors.ink} />}
        </Pressable>
      </View>

      {offline ? <OfflineBanner /> : null}

      <View style={styles.between}>
        {city ? (
          <View style={styles.place}>
            <MapPin size={17} color={colors.ink} />
            <Text style={styles.placeText}>{city}</Text>
          </View>
        ) : (
          <View />
        )}
        {balance !== undefined ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.navigate("/(worker)/(tabs)/rewards")}
            style={styles.rewardPill}
          >
            <Star size={16} color={colors.ink} />
            <Text style={styles.rewardText}>{dollarsFromCents(balance)} RxRewards</Text>
          </Pressable>
        ) : null}
      </View>

      <PageTitle
        title="Request a shift"
        sub={`${greeting()}${name ? `, ${name.split(/\s+/)[0]}` : ""}. Prices upfront, plus RxRewards on every completed shift.`}
      />

      {worker && worker.registrationStatus !== "VERIFIED" ? (
        <Banner tone="gold" title="You can browse, but not apply yet" onPress={() => router.push("/(worker)/credentials")}>
          {isUnderReview(worker.registrationStatus)
            ? "Our team is reviewing your registration. You can apply once it is verified."
            : canEditRegistration(worker.registrationStatus)
              ? "Finish your registration. You can apply once it is verified."
              : "Your registration isn't active. Tap to see its status."}
        </Banner>
      ) : null}

      <View style={styles.tiles}>
        <Tile icon={BriefcaseMedical} label="Shifts" bg={colors.blueTint} fg={colors.blueDark} onPress={find} />
        <Tile
          icon={Zap}
          label="Emergency"
          bg={colors.red}
          fg={colors.white}
          badge={emergencyCount > 0 ? `${emergencyCount} open` : undefined}
          onPress={() => router.navigate("/(worker)/(tabs)/emergency")}
        />
        <Tile
          icon={Star}
          label="RxRewards"
          bg={colors.gold}
          fg={colors.ink}
          onPress={() => router.navigate("/(worker)/(tabs)/rewards")}
        />
        <Tile
          icon={Calendar}
          label="Schedule"
          badge={booked > 0 ? `${booked} booked` : undefined}
          onPress={() => router.navigate("/(worker)/(tabs)/schedule")}
        />
        <Tile icon={Wallet} label="Earnings" onPress={() => router.push("/(worker)/earnings")} />
        <Tile icon={ChartColumn} label="My numbers" bg={colors.ink} fg={colors.white} onPress={() => router.push("/(worker)/numbers")} />
        <Tile
          icon={FileText}
          label="Applications"
          badge={pending > 0 ? `${pending} pending` : undefined}
          onPress={() => router.navigate("/(worker)/(tabs)/schedule/applications")}
        />
        <Tile icon={User} label="Profile" onPress={() => router.navigate("/(worker)/(tabs)/profile")} />
      </View>

      <Pressable accessibilityRole="button" onPress={find} style={styles.where}>
        <Search size={20} color={colors.ink} />
        <View style={styles.flex}>
          <Text style={styles.whereTitle}>Where and when do you want to work?</Text>
          <Text style={styles.whereSub}>City, chain, dates, distance and rate</Text>
        </View>
        <ChevronRight size={20} color={colors.ink} />
      </Pressable>
      <Button title="See shifts & prices" onPress={find} style={styles.cta} />

      {emergencyCount > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.navigate("/(worker)/(tabs)/emergency")}
          style={styles.emergency}
        >
          <Zap size={24} color={colors.white} />
          <View style={styles.flex}>
            <Text style={styles.emergencyTitle}>
              {emergencyCount} emergency shift{emergencyCount === 1 ? "" : "s"}
            </Text>
            <Text style={styles.emergencyText}>Cover needed within 24 hours for your role</Text>
          </View>
          <ChevronRight size={22} color={colors.white} />
        </Pressable>
      ) : null}

      <Heading action={{ label: "See all", onPress: find }}>Next open shifts</Heading>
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
        <EmptyPanel icon={Search} title="No open shifts yet" text="New shifts for your role show here as pharmacies post them." />
      )}
    </ScrollView>
  );
}

function Tile({
  icon: Icon,
  label,
  badge,
  bg = colors.surface,
  fg = colors.ink,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  badge?: string;
  bg?: string;
  fg?: string;
  onPress: () => void;
}): ReactNode {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge}` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
    >
      <View style={[styles.tileIcon, { backgroundColor: bg }]}>
        <Icon size={27} color={fg} />
      </View>
      {badge ? (
        <View style={styles.tileBadge}>
          <Text fixed style={styles.tileBadgeText}>{badge}</Text>
        </View>
      ) : null}
      <Text fixed numberOfLines={1} adjustsFontSizeToFit style={styles.tileLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.75 },
  between: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.ink,
    borderRadius: 18,
    padding: 12,
  },
  barCity: { flex: 1, color: colors.white, fontSize: 17, fontWeight: "700" },
  bell: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#26272E",
    alignItems: "center",
    justifyContent: "center",
  },
  count: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: colors.red,
    alignItems: "center",
    justifyContent: "center",
  },
  countText: { color: colors.white, fontSize: 11, fontWeight: "800" },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 14.5, fontWeight: "800", color: colors.ink },
  place: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  placeText: { fontSize: 14.5, fontWeight: "600", color: colors.ink, flexShrink: 1 },
  rewardPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: colors.gold,
  },
  rewardText: { fontSize: 14.5, fontWeight: "800", color: colors.ink },
  tiles: { flexDirection: "row", flexWrap: "wrap", rowGap: 18, marginTop: 6 },
  tile: { width: "25%", alignItems: "center", gap: 8 },
  tileIcon: { width: 64, height: 64, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  tileBadge: {
    position: "absolute",
    top: -8,
    right: 0,
    backgroundColor: colors.blue,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.white,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  tileBadgeText: { color: colors.white, fontSize: 11, fontWeight: "800" },
  tileLabel: { fontSize: 12.5, fontWeight: "600", color: colors.ink, textAlign: "center" },
  where: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 16,
    marginTop: 4,
  },
  whereTitle: { fontSize: 15.5, fontWeight: "700", color: colors.ink },
  whereSub: { fontSize: 13.5, color: colors.muted, marginTop: 2 },
  cta: { minHeight: 56 },
  emergency: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: colors.red,
    borderRadius: 16,
    padding: 16,
  },
  emergencyTitle: { fontSize: 16.5, fontWeight: "800", color: colors.white },
  emergencyText: { fontSize: 14, color: colors.white, marginTop: 2 },
});
