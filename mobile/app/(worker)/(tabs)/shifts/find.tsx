import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, TextInput, View } from "react-native";
import { FONT, Text } from "../../../../src/components/Text";
import { BackButton, EmptyPanel, PageTitle, ShiftCard, SkeletonCards, useTopInset } from "../../../../src/components/kit";
import { useLiveRefresh } from "../../../../src/lib/useLiveRefresh";
import { endOfDayIn, searchKey, startOfToday, weekend } from "../../../../src/lib/shifts";
import { useRouter } from "expo-router";
import { Search, SlidersHorizontal, X } from "lucide-react-native";
import { api, apiErrorText } from "../../../../src/lib/api";
import { useAuth } from "../../../../src/contexts/AuthContext";
import {
  parseLocalDate,
  ROLE_OPTIONS,
  SORT_OPTIONS,
  WORKER_ROLE_LABELS,
  type PharmacyChain,
  type Shift,
  type ShiftSearchResponse,
  type ShiftSort,
  type WorkerRole,
} from "../../../../src/lib/marketplace";
import {
  Button,
  Card,
  ChainLogo,
  Chip,
  ErrorBanner,
  Field,
  Input,
  Loading,
  ui,
} from "../../../../src/components/ui";
import { colors } from "../../../../src/theme/colors";

type DatePreset = "any" | "today" | "weekend" | "7d" | "30d" | "custom";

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
  boosted: boolean;
  emergency: boolean;
  sort: ShiftSort;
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
  boosted: false,
  emergency: false,
  sort: "SOONEST",
};

const QUICK_CHAINS = 7;
const RADII = ["5", "10", "25", "50", "100", "250"];
const PAGE_SIZE = 20;

const DATE_PRESETS: Array<{ value: DatePreset; label: string }> = [
  { value: "any", label: "Any date" },
  { value: "today", label: "Today" },
  { value: "weekend", label: "Weekend" },
  { value: "7d", label: "Next 7 days" },
  { value: "30d", label: "Next 30 days" },
  { value: "custom", label: "Custom" },
];

/** Date range for the filters, or an error to show instead of searching. */
function dateRange(f: Filters): { from?: Date; to?: Date; error?: string } {
  switch (f.datePreset) {
    case "any":
      return {};
    case "today":
      return { from: startOfToday(), to: endOfDayIn(0) };
    case "weekend":
      return weekend();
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
  if (f.boosted) p.push(["boosted", "true"]);
  if (f.emergency) p.push(["emergency", "true"]);
  p.push(["sort", f.sort]);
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
    f.boosted,
    f.emergency,
  ].filter(Boolean).length;
}

/** Find Shifts — GET /shifts with role, dates, min rate, city, chain, radius and availability filters. */
export default function WorkerShiftsScreen() {
  const router = useRouter();
  const top = useTopInset();
  const [query, setQuery] = useState("");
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

  // First page only, so a list the worker has scrolled further down never jumps back.
  useLiveRefresh(async () => {
    if (page > 1 || loading || refreshing || loadingMore) return;
    const mine = requestId.current;
    const data = await api<ShiftSearchResponse>(`/shifts?${toQuery(applied, 1)}`);
    if (mine !== requestId.current) return;
    setShifts(data.shifts);
    setTotal(data.total);
    setError(null);
  });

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

  /** Quick chips and chain tiles apply at once, keeping the other filters. */
  function apply(change: Partial<Filters>) {
    setFilterError(null);
    setDraft((d) => ({ ...d, ...change }));
    setApplied((a) => ({ ...a, ...change }));
  }

  /** The search box takes a chain name or a city (the API filters by either). */
  function searchText() {
    const text = query.trim();
    const key = searchKey(text);
    const chain = key.length >= 2 ? chains.find((c) => searchKey(c.name).includes(key)) : undefined;
    apply(chain ? { chainId: chain.id, city: "" } : { city: text, chainId: "" });
  }

  function reset() {
    setQuery("");
    setDraft({ ...EMPTY, sort: applied.sort });
    setApplied({ ...EMPTY, sort: applied.sort });
    setFilterError(null);
  }

  const count = activeFilterCount(applied);
  // Chosen chain first, so it never scrolls out of the short list.
  const quickChains = [
    ...chains.filter((c) => c.id === applied.chainId),
    ...chains.filter((c) => c.id !== applied.chainId),
  ].slice(0, QUICK_CHAINS);
  const canLoadMore = shifts.length < total && !loading && !loadingMore;

  const header = (
    <View style={styles.header}>
      <BackButton />
      <PageTitle title="Find a shift" sub="Total pay first. RxRewards come on top of every completed shift." />
      <View style={styles.searchBox}>
        <Search size={20} color={colors.muted} />
        <TextInput
          maxFontSizeMultiplier={1.4}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={searchText}
          returnKeyType="search"
          placeholder="Search city or pharmacy chain"
          placeholderTextColor={colors.muted}
          autoCorrect={false}
          accessibilityLabel="Search city or pharmacy chain"
          style={styles.searchInput}
        />
        {query ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={12}
            onPress={() => {
              setQuery("");
              apply({ city: "", chainId: "" });
            }}
          >
            <X size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      {chains.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Browse by chain</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            <ChainTile name="All chains" selected={applied.chainId === ""} onPress={() => apply({ chainId: "" })} />
            {quickChains.map((c) => (
              <ChainTile key={c.id} name={c.name} chain={c} selected={applied.chainId === c.id} onPress={() => apply({ chainId: c.id })} />
            ))}
          </ScrollView>
        </View>
      )}

      <View style={ui.wrap}>
        <Chip label="All shifts" selected={count === 0} onPress={reset} />
        <Chip
          label="Emergency"
          selected={applied.emergency}
          onPress={() => apply({ emergency: !applied.emergency })}
        />
        <Chip label="Boosted" selected={applied.boosted} onPress={() => apply({ boosted: !applied.boosted })} />
        <Chip
          label="Weekend"
          selected={applied.datePreset === "weekend"}
          onPress={() => apply({ datePreset: applied.datePreset === "weekend" ? "any" : "weekend" })}
        />
        {hasPostal && (
          <Chip
            label="Under 5 km"
            selected={applied.radiusKm === "5"}
            onPress={() => apply({ radiusKm: applied.radiusKm === "5" ? "" : "5" })}
          />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showFilters }}
          onPress={() => setShowFilters((v) => !v)}
          style={styles.filterButton}
        >
          <SlidersHorizontal size={16} color={colors.ink} />
          <Text style={styles.filterText}>
            {showFilters ? "Hide filters" : count > 0 ? `All filters (${count})` : "All filters"}
          </Text>
        </Pressable>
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
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Sort by</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {SORT_OPTIONS.filter((o) => hasPostal || o.value !== "NEAREST").map((o) => (
            <Chip key={o.value} label={o.label} selected={applied.sort === o.value} onPress={() => apply({ sort: o.value })} />
          ))}
        </ScrollView>
      </View>
      {!loading && shifts.length > 0 && (
        <Text style={styles.sectionLabel}>
          {total} shift{total === 1 ? " matches" : "s match"}
        </Text>
      )}
    </View>
  );

  return (
    <FlatList
      style={ui.screen}
      contentContainerStyle={[styles.list, { paddingTop: top }]}
      keyboardShouldPersistTaps="handled"
      data={loading ? [] : shifts}
      keyExtractor={(s) => s.id}
      ListHeaderComponent={header}
      renderItem={({ item }) => (
        <ShiftCard
          shift={item}
          onPress={() => router.push({ pathname: "/(worker)/shift/[id]", params: { id: item.id } })}
        />
      )}
      ListEmptyComponent={
        loading ? (
          <SkeletonCards />
        ) : error ? undefined : (
          <EmptyPanel
            icon={Search}
            title="No shifts match yet"
            text={count > 0 ? "Try more days, a longer distance or a lower rate." : "New shifts for your role show here as pharmacies post them."}
          >
            {count > 0 ? <Button title="Clear filters" variant="secondary" onPress={reset} /> : null}
          </EmptyPanel>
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

function ChainTile({
  name,
  chain,
  selected,
  onPress,
}: {
  name: string;
  chain?: PharmacyChain;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chain, selected && styles.chainOn]}
    >
      {chain ? <ChainLogo chain={chain} fallbackName={name} size={36} /> : <Text fixed style={styles.chainAll}>All</Text>}
      <Text fixed style={styles.chainName} numberOfLines={2}>
        {name}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { paddingHorizontal: 20, gap: 12, paddingBottom: 32 },
  header: { gap: 14, marginBottom: 2 },
  filters: { gap: 14 },
  chipRow: { gap: 8, paddingRight: 8 },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  switchLabel: { fontSize: 14.5, color: colors.ink, fontWeight: "600" },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 54,
    borderRadius: 27,
    backgroundColor: colors.surface,
    paddingHorizontal: 18,
  },
  searchInput: { flex: 1, fontSize: 16, fontFamily: FONT.regular, letterSpacing: 0, color: colors.ink, paddingVertical: 14 },
  section: { gap: 8 },
  sectionLabel: { fontSize: 14, fontWeight: "600", color: colors.muted },
  chain: {
    width: 96,
    minHeight: 92,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  chainOn: { borderColor: colors.blue, backgroundColor: colors.blueTint },
  chainAll: { fontSize: 17, fontWeight: "800", color: colors.ink },
  chainName: { fontSize: 11.5, fontWeight: "600", color: colors.ink, textAlign: "center" },
  filterButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  filterText: { fontSize: 14, fontWeight: "700", color: colors.ink },
});
