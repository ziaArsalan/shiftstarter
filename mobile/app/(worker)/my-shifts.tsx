import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { api, apiErrorText } from "../../src/lib/api";
import {
  bookingTerms,
  changeCount,
  diffTerms,
  formatCents,
  formatDateTime,
  formatRate,
  formatShiftWindow,
  requestStatusLabel,
  shiftTerms,
  termsToForm,
  WORKER_ROLE_LABELS,
  type ApplicationStatus,
  type Booking,
  type BookingAction,
  type WorkerApplication,
} from "../../src/lib/marketplace";
import {
  Button,
  Card,
  ChainLogo,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  Loading,
  NoticeBanner,
  RewardPill,
  rewardBreakdown,
  Segmented,
  StatusBadge,
  TermsDiff,
  TermsSummary,
  ui,
} from "../../src/components/ui";
import { TermsEditor } from "../../src/components/TermsEditor";
import { colors } from "../../src/theme/colors";

type Tab = "applications" | "booked";

const STATUS_HINT: Partial<Record<ApplicationStatus, string>> = {
  REJECTED: "The pharmacy chose not to go ahead.",
  VOIDED: "Closed because the shift was filled by someone else or cancelled.",
  WITHDRAWN: "You withdrew this application.",
};

// The server writes these machine reasons into responseNote when it voids a request.
const SYSTEM_RESPONSE_NOTES = ["SHIFT_FILLED", "SHIFT_CANCELLED", "TERMS_CHANGED"];

/**
 * My Shifts — "Applications": GET /workers/me/applications (status, request
 * state, accept/decline an owner counter, withdraw). "Booked": GET /bookings
 * (worker scope) with the agreed-terms snapshot and accept/decline for an
 * owner-initiated change request. Same endpoints as the web.
 */
export default function MyShiftsScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === "booked" ? "booked" : "applications");
  const [apps, setApps] = useState<WorkerApplication[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (params.tab === "booked" || params.tab === "applications") setTab(params.tab);
  }, [params.tab]);

  const load = useCallback(async (mode: "quiet" | "refresh") => {
    if (mode === "refresh") setRefreshing(true);
    try {
      const [a, b] = await Promise.all([
        api<{ applications: WorkerApplication[]; total: number }>("/workers/me/applications?pageSize=100"),
        api<{ bookings: Booking[]; total: number }>("/bookings?scope=worker&pageSize=100"),
      ]);
      setApps(a.applications);
      setBookings(b.bookings);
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
      void load("quiet");
    }, [load]),
  );

  const needsResponse = useMemo(
    () => ({
      applications: apps.filter((a) => a.latestChangeRequest?.status === "OPEN" && a.latestChangeRequest.proposedBy === "ORGANIZATION").length,
      booked: bookings.filter((b) => b.openChangeRequest?.proposedBy === "ORGANIZATION").length,
    }),
    [apps, bookings],
  );

  const reload = () => void load("quiet");

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={ui.content}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load("refresh")} tintColor={colors.blue} />}
    >
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: "applications", label: `Applications${needsResponse.applications ? ` (${needsResponse.applications})` : ""}` },
          { value: "booked", label: `Booked${needsResponse.booked ? ` (${needsResponse.booked})` : ""}` },
        ]}
      />
      {error && <ErrorBanner message={error} />}
      {loading ? (
        <Loading />
      ) : tab === "applications" ? (
        apps.length === 0 ? (
          <EmptyState>You haven&apos;t applied to any shifts yet. Find one in the Find Shifts tab.</EmptyState>
        ) : (
          apps.map((a) => <ApplicationCard key={a.id} a={a} onChanged={reload} onViewBooking={() => setTab("booked")} />)
        )
      ) : bookings.length === 0 ? (
        <EmptyState>No bookings yet. When a pharmacy accepts you, the booking shows here.</EmptyState>
      ) : (
        bookings.map((b) => <BookingCard key={b.id} b={b} onChanged={reload} />)
      )}
    </ScrollView>
  );
}

function useAction(onChanged: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<unknown>, success: string) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(success);
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setBusy(null);
      onChanged();
    }
  }

  return { busy, error, notice, run };
}

function ShiftHeader({ a }: { a: WorkerApplication }) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.navigate({ pathname: "/(worker)/shifts/[id]", params: { id: a.shift.id } })}
      style={styles.header}
    >
      <ChainLogo chain={a.shift.chain} fallbackName={a.shift.organization.name} size={40} />
      <View style={styles.flex}>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {WORKER_ROLE_LABELS[a.shift.roleRequired]} · {a.shift.chain?.name ?? a.shift.organization.name}
        </Text>
        <Text style={ui.small}>
          {formatShiftWindow(a.shift.startAt, a.shift.endAt)} · {formatRate(a.shift.hourlyRate)} · {a.shift.location.city}
        </Text>
        <View style={styles.pill}>
          <RewardPill
            baseCents={a.shift.baseRewardCents}
            boostCents={a.shift.rewardBoostCents}
            totalCents={a.shift.totalRewardCents}
          />
        </View>
      </View>
    </Pressable>
  );
}

function ApplicationCard({
  a,
  onChanged,
  onViewBooking,
}: {
  a: WorkerApplication;
  onChanged: () => void;
  onViewBooking: () => void;
}) {
  const { busy, error, notice, run } = useAction(onChanged);
  const [requesting, setRequesting] = useState(false);
  const r = a.latestChangeRequest;
  const open = r && r.status === "OPEN" ? r : null;
  const counterForMe = open && open.proposedBy === "ORGANIZATION";
  const mineOpen = open && open.proposedBy === "WORKER";
  const pending = a.status === "PENDING";

  const respond = (action: "ACCEPT" | "DECLINE" | "WITHDRAW", success: string) => {
    if (!open) return;
    void run(action, () => api(`/change-requests/${open.id}`, { method: "PATCH", body: { action } }), success);
  };

  function withdrawApplication() {
    Alert.alert("Withdraw application?", "Any open change request is closed too.", [
      { text: "Keep it", style: "cancel" },
      {
        text: "Withdraw",
        style: "destructive",
        onPress: () =>
          void run(
            "withdraw-app",
            () => api(`/applications/${a.id}`, { method: "PATCH", body: { action: "WITHDRAW" } }),
            "Application withdrawn.",
          ),
      },
    ]);
  }

  return (
    <Card style={styles.gap}>
      <View style={styles.between}>
        <StatusBadge status={a.status} />
        <Text style={ui.small}>Applied {formatDateTime(a.appliedAt)}</Text>
      </View>
      <ShiftHeader a={a} />
      {STATUS_HINT[a.status] && <Text style={ui.small}>{STATUS_HINT[a.status]}</Text>}

      {r && (
        <View style={[styles.request, counterForMe && styles.requestHighlight]}>
          <View style={styles.between}>
            <Text style={styles.requestTitle}>
              {r.proposedBy === "ORGANIZATION" ? "Counter offer from the pharmacy" : "Your requested changes"}
            </Text>
            <StatusBadge status={r.status} label={requestStatusLabel(r)} />
          </View>
          <TermsDiff
            original={r.baseline}
            proposed={r.proposedTerms}
            originalLabel="Posted"
            proposedLabel={r.proposedBy === "ORGANIZATION" ? "Their offer" : "You asked for"}
          />
          {r.note ? <Text style={ui.body}>Note: {r.note}</Text> : null}
          {r.responseNote && !SYSTEM_RESPONSE_NOTES.includes(r.responseNote) ? (
            <Text style={ui.body}>Response: {r.responseNote}</Text>
          ) : null}
          {r.status === "DECLINED" && r.proposedBy === "WORKER" && pending && (
            <Text style={ui.small}>Your application is still active at the posted terms.</Text>
          )}
          {counterForMe && (
            <View style={ui.actions}>
              <Button
                title="Decline"
                variant="secondary"
                disabled={busy !== null}
                loading={busy === "DECLINE"}
                onPress={() => respond("DECLINE", "Counter declined. You're still in the running at the posted terms.")}
              />
              <Button
                title="Accept & get booked"
                variant="success"
                disabled={busy !== null}
                loading={busy === "ACCEPT"}
                onPress={() => respond("ACCEPT", "Accepted. You're booked on these terms.")}
              />
            </View>
          )}
          {mineOpen && (
            <View style={ui.actions}>
              <Button
                title="Withdraw request"
                variant="ghost"
                disabled={busy !== null}
                loading={busy === "WITHDRAW"}
                onPress={() => respond("WITHDRAW", "Request withdrawn. Your application stays at the posted terms.")}
              />
            </View>
          )}
        </View>
      )}

      {error && <ErrorBanner message={error} />}
      {notice && <NoticeBanner message={notice} />}

      {requesting ? (
        <RequestChangesForm a={a} onDone={() => { setRequesting(false); onChanged(); }} onCancel={() => setRequesting(false)} />
      ) : (
        <View style={ui.actions}>
          {a.booking && <Button title="View booking" onPress={onViewBooking} />}
          {pending && !open && a.shift.assignable && (
            <Button title="Request changes" variant="secondary" onPress={() => setRequesting(true)} />
          )}
          {pending && (
            <Button
              title="Withdraw application"
              variant="ghost"
              disabled={busy !== null}
              loading={busy === "withdraw-app"}
              onPress={withdrawApplication}
            />
          )}
        </View>
      )}
    </Card>
  );
}

/** POST /applications/:id/change-requests on a PENDING application (same as the web modal). */
function RequestChangesForm({ a, onDone, onCancel }: { a: WorkerApplication; onDone: () => void; onCancel: () => void }) {
  const posted = useMemo(() => shiftTerms(a.shift), [a.shift]);
  const [form, setForm] = useState(() => termsToForm(posted));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const diff = useMemo(() => diffTerms(posted, form), [posted, form]);
  const count = changeCount(diff.changes);
  const hasErrors = Object.keys(diff.errors).length > 0;

  async function submit() {
    if (count === 0 || hasErrors) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/applications/${a.id}/change-requests`, {
        method: "POST",
        body: { changes: diff.changes, note: note.trim() || undefined },
      });
      onDone();
    } catch (err) {
      setError(apiErrorText(err));
      setBusy(false);
    }
  }

  return (
    <View style={styles.gap}>
      <Text style={styles.requestTitle}>Request changes</Text>
      <Text style={ui.small}>The pharmacy can accept (you&apos;re booked on these terms), counter, or decline.</Text>
      {error && <ErrorBanner message={error} />}
      <TermsEditor reference={posted} value={form} onChange={setForm} diff={diff} />
      <Field label="Why these changes? (optional)">
        <Input value={note} onChangeText={setNote} multiline maxLength={1000} style={styles.multiline} />
      </Field>
      <Text style={ui.small}>
        {hasErrors
          ? "Fix the highlighted fields."
          : count === 0
            ? "Change at least one term to request changes."
            : `${count} term${count === 1 ? "" : "s"} changed`}
      </Text>
      <View style={ui.actions}>
        <Button title="Cancel" variant="secondary" onPress={onCancel} disabled={busy} />
        <Button title="Send request" onPress={() => void submit()} loading={busy} disabled={count === 0 || hasErrors} />
      </View>
    </View>
  );
}

const ACTION_LABELS: Record<BookingAction, string> = {
  CHECK_IN: "Check in",
  COMPLETE: "Mark completed",
  CANCEL: "Cancel booking",
};

const ACTION_SUCCESS: Record<BookingAction, string> = {
  CHECK_IN: "Checked in.",
  COMPLETE: "Shift completed.",
  CANCEL: "Booking cancelled.",
};

const ACTION_CONFIRM: Record<BookingAction, string | null> = {
  CHECK_IN: null,
  COMPLETE: "Mark this shift as completed?",
  CANCEL: "Cancel this booking? The shift will be closed and the pharmacy notified.",
};

/** One booking with its AGREED terms (the snapshot, never the posting's current terms). */
function BookingCard({ b, onChanged }: { b: Booking; onChanged: () => void }) {
  const { busy, error, notice, run } = useAction(onChanged);
  const agreed = bookingTerms(b);
  const open = b.openChangeRequest;
  const ownerRequest = open && open.proposedBy === "ORGANIZATION" ? open : null;

  function respond(action: "ACCEPT" | "DECLINE") {
    if (!ownerRequest) return;
    void run(
      action,
      () => api(`/change-requests/${ownerRequest.id}`, { method: "PATCH", body: { action } }),
      action === "ACCEPT" ? "Change accepted. Your booking has the new terms." : "Change declined. Your booking stays as it was.",
    );
  }

  function act(action: BookingAction) {
    const go = () =>
      void run(action, () => api(`/bookings/${b.id}`, { method: "PATCH", body: { action } }), ACTION_SUCCESS[action]);
    const confirm = ACTION_CONFIRM[action];
    if (!confirm) return go();
    Alert.alert(ACTION_LABELS[action], confirm, [
      { text: "Not now", style: "cancel" },
      { text: ACTION_LABELS[action], style: action === "CANCEL" ? "destructive" : "default", onPress: go },
    ]);
  }

  return (
    <Card style={styles.gap}>
      <View style={styles.header}>
        <ChainLogo chain={b.shift.chain} fallbackName={b.shift.organization.name} size={40} />
        <View style={styles.flex}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {b.shift.title}
          </Text>
          <Text style={ui.small}>
            {b.shift.chain?.name ?? b.shift.organization.name} · {b.shift.location.name}, {b.shift.location.city}
          </Text>
        </View>
        <StatusBadge status={b.status} />
      </View>

      <Text style={styles.label}>Agreed terms</Text>
      <TermsSummary terms={agreed} />
      <Text style={ui.body}>
        Shift reward: <Text style={styles.bold}>{formatCents(b.totalRewardCents)}</Text> (
        {rewardBreakdown(b.baseRewardCents, b.rewardBoostCents, " from the pharmacy")})
      </Text>
      <Text style={ui.small}>
        Booked {formatDateTime(b.confirmedAt)}
        {b.checkedInAt ? ` · checked in ${formatDateTime(b.checkedInAt)}` : ""}
        {b.completedAt ? ` · completed ${formatDateTime(b.completedAt)}` : ""}
        {b.cancelledAt ? ` · cancelled ${formatDateTime(b.cancelledAt)}` : ""}
      </Text>

      {ownerRequest && (
        <View style={[styles.request, styles.requestHighlight]}>
          <Text style={styles.requestTitle}>
            The pharmacy asked to change this booking. Nothing changes unless you accept.
          </Text>
          <TermsDiff original={ownerRequest.baseline} proposed={ownerRequest.proposedTerms} originalLabel="Current" proposedLabel="Proposed" />
          {ownerRequest.note ? <Text style={ui.body}>Note: {ownerRequest.note}</Text> : null}
          <View style={ui.actions}>
            <Button
              title="Decline"
              variant="secondary"
              onPress={() => respond("DECLINE")}
              loading={busy === "DECLINE"}
              disabled={busy !== null}
            />
            <Button
              title="Accept change"
              variant="success"
              onPress={() => respond("ACCEPT")}
              loading={busy === "ACCEPT"}
              disabled={busy !== null}
            />
          </View>
        </View>
      )}

      {!open && b.latestChangeRequest?.status === "DECLINED" && b.status === "CONFIRMED" && (
        <Text style={ui.small}>The last requested change was declined; the booking kept its terms.</Text>
      )}

      {error && <ErrorBanner message={error} />}
      {notice && <NoticeBanner message={notice} />}

      {b.allowedActions.length > 0 && (
        <View style={ui.actions}>
          {b.allowedActions.includes("CANCEL") && (
            <Button title={ACTION_LABELS.CANCEL} variant="danger" onPress={() => act("CANCEL")} loading={busy === "CANCEL"} disabled={busy !== null} />
          )}
          {b.allowedActions.includes("CHECK_IN") && (
            <Button title={ACTION_LABELS.CHECK_IN} onPress={() => act("CHECK_IN")} loading={busy === "CHECK_IN"} disabled={busy !== null} />
          )}
          {b.allowedActions.includes("COMPLETE") && (
            <Button title={ACTION_LABELS.COMPLETE} variant="success" onPress={() => act("COMPLETE")} loading={busy === "COMPLETE"} disabled={busy !== null} />
          )}
        </View>
      )}
      {b.status === "CONFIRMED" && !b.allowedActions.includes("CHECK_IN") && (
        <Text style={[ui.small, styles.right]}>Check-in opens an hour before the shift starts.</Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: 10 },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  header: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  headerTitle: { fontSize: 15, fontWeight: "700", color: colors.navy },
  pill: { marginTop: 4 },
  label: { fontSize: 12, fontWeight: "700", color: colors.gray[500], textTransform: "uppercase", letterSpacing: 0.5 },
  bold: { fontWeight: "700", color: colors.ink },
  right: { textAlign: "right" },
  request: { borderWidth: 1, borderColor: colors.gray[200], borderRadius: 8, padding: 10, gap: 8 },
  requestHighlight: { borderColor: "#BFDBFE", backgroundColor: "#EFF6FF" },
  requestTitle: { fontSize: 14, fontWeight: "700", color: colors.navy, flexShrink: 1 },
  multiline: { minHeight: 64, textAlignVertical: "top" },
});
