import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { api, apiErrorText } from "../../../src/lib/api";
import { useAuth } from "../../../src/contexts/AuthContext";
import {
  formatRate,
  formatShiftWindow,
  parseLocalDate,
  ROLE_OPTIONS,
  WORKER_ROLE_LABELS,
  type PharmacyChain,
  type Shift,
  type ShiftSearchResponse,
  type WorkerRole,
} from "../../../src/lib/marketplace";
import {
  Button,
  Card,
  ChainLogo,
  Chip,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  Loading,
  RewardPill,
  ui,
} from "../../../src/components/ui";
import { colors } from "../../../src/theme/colors";

type DatePreset = "any" | "today" | "7d" | "30d" | "custom";

interface Filters {
  role: WorkerRole | "ALL" | ""; // "" = server default (my role)
  datePreset: DatePreset;
  from: string; // YYYY-MM-DD (custom)
  to: string;
  minRate: string;
  city: string;
  chainId: string;
  radiusKm: string;
  fitsMyAvailability: boolean;
}

const EMPTY: Filters = {
  role: "",
  datePreset: "any",
  from: "",
  to: "",
  minRate: "",
  city: "",
  chainId: "",
  radiusKm: "",
  fitsMyAvailability: false,
};

const RADII = ["5", "10", "25", "50", "100", "250"];
const PAGE_SIZE = 20;

const DATE_PRESETS: Array<{ value: DatePreset; label: string }> = [
  { value: "any", label: "Any date" },
  { value: "today", label: "Today" },
  { value: "7d", label: "Next 7 days" },
  { value: "30d", label: "Next 30 days" },
  { value: "custom", label: "Custom" },
];

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function endOfDayIn(days: number): Date {
  const d = startOfToday();
  d.setDate(d.getDate() + days);
  d.setHours(23, 59, 59, 0);
  return d;
}

/** Date range for the filters, or an error to show instead of searching. */
function dateRange(f: Filters): { from?: Date; to?: Date; error?: string } {
  switch (f.datePreset) {
    case "any":
      return {};
    case "today":
      return { from: startOfToday(), to: endOfDayIn(0) };
    case "7d":
      return { from: startOfToday(), to: endOfDayIn(6) };
    case "30d":
      return { from: startOfToday(), to: endOfDayIn(29) };
    case "custom": {
      const from = f.from.trim() ? parseLocalDate(f.from) : undefined;
      const to = f.to.trim() ? parseLocalDate(f.to, true) : undefined;
      if (from === null || to === null) return { error: "Dates use the format YYYY-MM-DD." };
      if (from && to && from > to) return { error: "'To' must be on or after 'From'." };
      return { from: from ?? undefined, to: to ?? undefined };
    }
  }
}

function toQuery(f: Filters, page: number): string {
  const p: Array<[string, string]> = [
    ["page", String(page)],
    ["pageSize", String(PAGE_SIZE)],
  ];
  if (f.role) p.push(["role", f.role]);
  const range = dateRange(f);
  if (range.from) p.push(["from", range.from.toISOString()]);
  if (range.to) p.push(["to", range.to.toISOString()]);
  if (f.minRate.trim()) p.push(["minRate", f.minRate.trim()]);
  if (f.city.trim()) p.push(["city", f.city.trim()]);
  if (f.chainId) p.push(["chainId", f.chainId]);
  if (f.radiusKm) p.push(["radiusKm", f.radiusKm]);
  if (f.fitsMyAvailability) p.push(["fitsMyAvailability", "true"]);
  return p.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
}

function activeFilterCount(f: Filters): number {
  return [
    f.role !== "",
    f.datePreset !== "any",
    f.minRate.trim() !== "",
    f.city.trim() !== "",
    f.chainId !== "",
    f.radiusKm !== "",
    f.fitsMyAvailability,
  ].filter(Boolean).length;
}

/** Find Shifts — GET /shifts with role, dates, min rate, city, chain, radius and availability filters. */
export default function WorkerShiftsScreen() {
  const router = useRouter();
  const { me } = useAuth();
  const hasPostal = Boolean(me?.worker?.postalCode);
  const myRole = me?.worker?.workerRole;

  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const [showFilters, setShowFilters] = useState(false);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [chains, setChains] = useState<PharmacyChain[]>([]);

  const [shifts, setShifts] = useState<Shift[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async (filters: Filters, nextPage: number, mode: "replace" | "append" | "refresh") => {
    const mine = ++requestId.current;
    if (mode === "replace") setLoading(true);
    if (mode === "refresh") setRefreshing(true);
    if (mode === "append") setLoadingMore(true);
    try {
      const data = await api<ShiftSearchResponse>(`/shifts?${toQuery(filters, nextPage)}`);
      if (mine !== requestId.current) return;
      setShifts((prev) => (mode === "append" ? [...prev, ...data.shifts.filter((s) => !prev.some((p) => p.id === s.id))] : data.shifts));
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

  useEffect(() => {
    void load(applied, 1, "replace");
  }, [applied, load]);

  useEffect(() => {
    api<{ chains: PharmacyChain[] }>("/chains")
      .then((d) => setChains(d.chains))
      .catch(() => setChains([]));
  }, []);

  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setDraft((d) => ({ ...d, [k]: v }));

  function search() {
    const range = dateRange(draft);
    if (range.error) {
      setFilterError(range.error);
      return;
    }
    if (draft.minRate.trim() && !(Number(draft.minRate) > 0)) {
      setFilterError("Minimum rate must be a number above 0.");
      return;
    }
    setFilterError(null);
    setApplied({ ...draft });
    setShowFilters(false);
  }

  function reset() {
    setDraft(EMPTY);
    setApplied(EMPTY);
    setFilterError(null);
  }

  const count = activeFilterCount(applied);
  const canLoadMore = shifts.length < total && !loading && !loadingMore;

  const header = (
    <View style={styles.header}>
      <View style={ui.row}>
        <Button
          title={showFilters ? "Hide filters" : count > 0 ? `Filters (${count})` : "Filters"}
          variant="secondary"
          onPress={() => setShowFilters((v) => !v)}
          style={styles.flex}
        />
        {count > 0 && <Button title="Clear" variant="ghost" onPress={reset} />}
      </View>

      {showFilters && (
        <Card style={styles.filters}>
          <Field label="Role">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              <Chip
                label={myRole ? `My role (${WORKER_ROLE_LABELS[myRole]})` : "My role"}
                selected={draft.role === ""}
                onPress={() => set("role", "")}
              />
              <Chip label="All roles" selected={draft.role === "ALL"} onPress={() => set("role", "ALL")} />
              {ROLE_OPTIONS.filter((r) => r.value !== myRole).map((r) => (
                <Chip key={r.value} label={r.label} selected={draft.role === r.value} onPress={() => set("role", r.value)} />
              ))}
            </ScrollView>
          </Field>

          <Field label="When">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {DATE_PRESETS.map((d) => (
                <Chip key={d.value} label={d.label} selected={draft.datePreset === d.value} onPress={() => set("datePreset", d.value)} />
              ))}
            </ScrollView>
          </Field>
          {draft.datePreset === "custom" && (
            <View style={ui.row}>
              <View style={styles.flex}>
                <Field label="From">
                  <Input value={draft.from} onChangeText={(t) => set("from", t)} placeholder="YYYY-MM-DD" autoCapitalize="none" autoCorrect={false} />
                </Field>
              </View>
              <View style={styles.flex}>
                <Field label="To">
                  <Input value={draft.to} onChangeText={(t) => set("to", t)} placeholder="YYYY-MM-DD" autoCapitalize="none" autoCorrect={false} />
                </Field>
              </View>
            </View>
          )}

          <View style={ui.row}>
            <View style={styles.flex}>
              <Field label="Min rate ($/h)">
                <Input value={draft.minRate} onChangeText={(t) => set("minRate", t)} keyboardType="decimal-pad" placeholder="Any" />
              </Field>
            </View>
            <View style={styles.flex}>
              <Field label="City">
                <Input value={draft.city} onChangeText={(t) => set("city", t)} placeholder="Any" />
              </Field>
            </View>
          </View>

          {chains.length > 0 && (
            <Field label="Pharmacy chain">
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                <Chip label="Any" selected={draft.chainId === ""} onPress={() => set("chainId", "")} />
                {chains.map((c) => (
                  <Chip key={c.id} label={c.name} selected={draft.chainId === c.id} onPress={() => set("chainId", c.id)} />
                ))}
              </ScrollView>
            </Field>
          )}

          <Field
            label="Distance"
            hint={hasPostal ? "Measured from your profile postal code" : "Add your postal code on the web profile to search by distance."}
          >
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              <Chip label="Any distance" selected={draft.radiusKm === ""} onPress={() => set("radiusKm", "")} />
              {RADII.map((r) => (
                <Chip
                  key={r}
                  label={`${r} km`}
                  selected={draft.radiusKm === r}
                  onPress={() => set("radiusKm", r)}
                  disabled={!hasPostal}
                />
              ))}
            </ScrollView>
          </Field>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Fits my availability</Text>
            <Switch
              value={draft.fitsMyAvailability}
              onValueChange={(v) => set("fitsMyAvailability", v)}
              trackColor={{ true: colors.blue, false: colors.gray[300] }}
              accessibilityLabel="Fits my availability"
            />
          </View>

          {filterError && <ErrorBanner message={filterError} />}
          <View style={ui.actions}>
            <Button title="Reset" variant="secondary" onPress={reset} />
            <Button title="Search" onPress={search} />
          </View>
        </Card>
      )}

      {error && <ErrorBanner message={error} />}
      {!loading && shifts.length > 0 && (
        <Text style={ui.small}>
          {total} shift{total === 1 ? "" : "s"}
        </Text>
      )}
    </View>
  );

  return (
    <FlatList
      style={ui.screen}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      data={loading ? [] : shifts}
      keyExtractor={(s) => s.id}
      ListHeaderComponent={header}
      renderItem={({ item }) => (
        <ShiftCard
          shift={item}
          onPress={() => router.push({ pathname: "/(worker)/shifts/[id]", params: { id: item.id } })}
        />
      )}
      ListEmptyComponent={
        loading ? (
          <Loading />
        ) : error ? undefined : (
          <EmptyState>No open shifts match these filters. Try widening the dates or distance.</EmptyState>
        )
      }
      ListFooterComponent={loadingMore ? <Loading /> : undefined}
      onEndReachedThreshold={0.4}
      onEndReached={() => {
        if (canLoadMore) void load(applied, page + 1, "append");
      }}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void load(applied, 1, "refresh")} tintColor={colors.blue} />
      }
    />
  );
}

function ShiftCard({ shift, onPress }: { shift: Shift; onPress: () => void }) {
  const brand = shift.chain?.name ?? shift.organization.name;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${WORKER_ROLE_LABELS[shift.roleRequired]} at ${brand}`}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <ChainLogo chain={shift.chain} fallbackName={shift.organization.name} />
      <View style={styles.cardBody}>
        <Text style={styles.cardRole} numberOfLines={1}>
          {WORKER_ROLE_LABELS[shift.roleRequired]}
        </Text>
        <Text style={styles.cardBrand} numberOfLines={1}>
          {brand} · {shift.location.city}
        </Text>
        <Text style={styles.cardWhen}>{formatShiftWindow(shift.startAt, shift.endAt)}</Text>
        <View style={styles.cardMeta}>
          <Text style={styles.cardRate}>{formatRate(shift.hourlyRate)}</Text>
          {shift.distanceKm !== null && <Text style={ui.small}>{shift.distanceKm} km away</Text>}
        </View>
        <RewardPill
          baseCents={shift.baseRewardCents}
          boostCents={shift.rewardBoostCents}
          totalCents={shift.totalRewardCents}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: 16, gap: 10, paddingBottom: 32 },
  header: { gap: 10, marginBottom: 4 },
  filters: { gap: 12 },
  chipRow: { gap: 8, paddingRight: 8 },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  switchLabel: { fontSize: 14, color: colors.navy, fontWeight: "600" },
  card: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.gray[200],
    padding: 14,
  },
  cardPressed: { opacity: 0.85 },
  cardBody: { flex: 1, gap: 3 },
  cardRole: { fontSize: 16, fontWeight: "700", color: colors.navy },
  cardBrand: { fontSize: 14, color: colors.gray[700] },
  cardWhen: { fontSize: 13, color: colors.gray[600] },
  cardMeta: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 2 },
  cardRate: { fontSize: 15, fontWeight: "700", color: colors.ink },
});
