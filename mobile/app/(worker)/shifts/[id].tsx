import { useCallback, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { api, apiErrorText } from "../../../src/lib/api";
import {
  changeCount,
  credentialLabel,
  diffTerms,
  formatCents,
  shiftTerms,
  termsToForm,
  WORKER_ROLE_LABELS,
  type Shift,
  type WorkerApplication,
} from "../../../src/lib/marketplace";
import {
  Button,
  Card,
  ChainLogo,
  ErrorBanner,
  Field,
  Input,
  Loading,
  NoticeBanner,
  RewardPill,
  rewardBreakdown,
  SectionTitle,
  StatusBadge,
  TermsSummary,
  ui,
} from "../../../src/components/ui";
import { TermsEditor } from "../../../src/components/TermsEditor";
import { colors } from "../../../src/theme/colors";

/** Shift detail (GET /shifts/:id) with every negotiable term, and Apply. */
export default function ShiftDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [shift, setShift] = useState<Shift | null>(null);
  const [mine, setMine] = useState<WorkerApplication | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (mode: "initial" | "refresh") => {
      if (!id) return;
      if (mode === "refresh") setRefreshing(true);
      try {
        const [s, apps] = await Promise.all([
          api<{ shift: Shift }>(`/shifts/${encodeURIComponent(id)}`),
          // Same call the web detail page makes to show "Your application".
          api<{ applications: WorkerApplication[] }>("/workers/me/applications?pageSize=100"),
        ]);
        setShift(s.shift);
        setMine(apps.applications.find((a) => a.shiftId === s.shift.id && a.status !== "WITHDRAWN") ?? null);
        setError(null);
      } catch (err) {
        setError(apiErrorText(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id],
  );

  useFocusEffect(
    useCallback(() => {
      void load("initial");
    }, [load]),
  );

  if (loading) return <Loading />;

  if (!shift) {
    return (
      <View style={[ui.screen, ui.content]}>
        <ErrorBanner message={error ?? "This shift isn't available."} />
        <Button title="Back to search" variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }

  const brand = shift.chain?.name ?? shift.organization.name;
  const goToApplications = () => router.navigate({ pathname: "/(worker)/my-shifts", params: { tab: "applications" } });
  const goToBooked = () => router.navigate({ pathname: "/(worker)/my-shifts", params: { tab: "booked" } });

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Stack.Screen options={{ title: WORKER_ROLE_LABELS[shift.roleRequired] }} />
      <ScrollView
        style={ui.screen}
        contentContainerStyle={ui.content}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load("refresh")} tintColor={colors.blue} />}
      >
        {error && <ErrorBanner message={error} />}

        <View style={styles.hero}>
          <ChainLogo chain={shift.chain} fallbackName={shift.organization.name} size={56} />
          <View style={styles.flex}>
            <Text style={ui.title}>{WORKER_ROLE_LABELS[shift.roleRequired]}</Text>
            <Text style={ui.body}>
              {brand} · {shift.location.name}
            </Text>
            <Text style={ui.small}>
              {shift.location.addressLine1}, {shift.location.city}, {shift.location.state}
              {shift.distanceKm !== null ? ` · ${shift.distanceKm} km away` : ""}
            </Text>
            <View style={styles.pill}>
              <RewardPill
                baseCents={shift.baseRewardCents}
                boostCents={shift.rewardBoostCents}
                totalCents={shift.totalRewardCents}
              />
            </View>
          </View>
        </View>

        <Card style={styles.gap}>
          <SectionTitle>{shift.title}</SectionTitle>
          <TermsSummary terms={shiftTerms(shift)} />
          <Text style={ui.body}>
            Shift reward: <Text style={styles.bold}>{formatCents(shift.totalRewardCents)}</Text> (
            {rewardBreakdown(shift.baseRewardCents, shift.rewardBoostCents, " from the pharmacy")})
          </Text>
          {shift.requiredCredentials.length > 0 && (
            <Text style={ui.body}>Required documents: {shift.requiredCredentials.map(credentialLabel).join(", ")}</Text>
          )}
          {shift.description ? <Text style={ui.body}>{shift.description}</Text> : null}
        </Card>

        {mine ? (
          <Card style={styles.gap}>
            <View style={styles.between}>
              <SectionTitle>Your application</SectionTitle>
              <StatusBadge status={mine.status} />
            </View>
            <Text style={ui.body}>
              {mine.status === "ACCEPTED"
                ? "You're booked on this shift."
                : mine.status === "PENDING" && mine.hasOpenChangeRequest
                  ? "You have requested changes. The pharmacy will accept, counter or decline."
                  : mine.status === "PENDING"
                    ? "You've applied. We'll notify you in Alerts when the pharmacy responds."
                    : "This application is closed."}
            </Text>
            <Button
              title={mine.booking ? "View booking" : "Go to my applications"}
              variant="secondary"
              onPress={mine.booking ? goToBooked : goToApplications}
            />
          </Card>
        ) : shift.assignable ? (
          <ApplyPanel shift={shift} onApplied={() => void load("refresh")} />
        ) : (
          <Card>
            <Text style={ui.body}>This shift is no longer open for applications.</Text>
          </Card>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/**
 * POST /shifts/:id/applications — at posted terms, or with requested changes
 * (ADR-017). In request-changes mode Submit stays disabled until at least one
 * term differs from the posted terms (same rule as the web); the API is still
 * the guard and its message is shown in plain words.
 */
function ApplyPanel({ shift, onApplied }: { shift: Shift; onApplied: () => void }) {
  const posted = useMemo(() => shiftTerms(shift), [shift]);
  const [coverNote, setCoverNote] = useState("");
  const [requesting, setRequesting] = useState(false);
  const [form, setForm] = useState(() => termsToForm(posted));
  const [changeNote, setChangeNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const diff = useMemo(() => diffTerms(posted, form), [posted, form]);
  const count = changeCount(diff.changes);
  const hasErrors = Object.keys(diff.errors).length > 0;
  const disabled = requesting && (count === 0 || hasErrors);

  async function submit() {
    if (disabled) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/shifts/${encodeURIComponent(shift.id)}/applications`, {
        method: "POST",
        body: {
          coverNote: coverNote.trim() || undefined,
          ...(requesting ? { changes: diff.changes, changeNote: changeNote.trim() || undefined } : {}),
        },
      });
      setSuccess(requesting ? "Applied with your requested changes." : "Application sent.");
      onApplied();
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (success) return <NoticeBanner message={success} />;

  return (
    <Card style={styles.gap}>
      <SectionTitle>Apply</SectionTitle>
      <Text style={ui.body}>
        Apply at the posted terms, or ask for changes. The pharmacy can accept (you&apos;re booked), counter, or decline
        (you stay in the running at the posted terms).
      </Text>
      {error && <ErrorBanner message={error} />}
      <Field label="Message to the pharmacy (optional)">
        <Input value={coverNote} onChangeText={setCoverNote} multiline maxLength={2000} style={styles.multiline} />
      </Field>

      <View style={styles.requestToggle}>
        <Text style={styles.requestLabel}>Request changes to the terms</Text>
        <Switch
          value={requesting}
          onValueChange={(v) => {
            setRequesting(v);
            if (!v) setForm(termsToForm(posted));
          }}
          trackColor={{ true: colors.blue, false: colors.gray[300] }}
          accessibilityLabel="Request changes to the terms"
        />
      </View>

      {requesting && (
        <View style={styles.gap}>
          <TermsEditor reference={posted} value={form} onChange={setForm} diff={diff} />
          <Field label="Why these changes? (optional)">
            <Input value={changeNote} onChangeText={setChangeNote} multiline maxLength={1000} style={styles.multiline} />
          </Field>
          <Text style={ui.small}>
            {hasErrors
              ? "Fix the highlighted fields."
              : count === 0
                ? "Change at least one term to request changes."
                : `${count} term${count === 1 ? "" : "s"} changed`}
          </Text>
        </View>
      )}

      <Button
        title={requesting ? "Apply with changes" : "Apply at posted terms"}
        onPress={() => void submit()}
        loading={busy}
        disabled={disabled}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: 10 },
  hero: { flexDirection: "row", gap: 14, alignItems: "flex-start" },
  pill: { marginTop: 6 },
  bold: { fontWeight: "700", color: colors.ink },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  multiline: { minHeight: 64, textAlignVertical: "top" },
  requestToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: colors.gray[200],
    borderRadius: 8,
    padding: 10,
  },
  requestLabel: { fontSize: 14, fontWeight: "600", color: colors.navy, flex: 1 },
});
