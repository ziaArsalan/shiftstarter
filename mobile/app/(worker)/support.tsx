import { useCallback, useState } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Check, Circle, Clock, X } from "lucide-react-native";
import { Text } from "../../src/components/Text";
import { Badge, Banner, Heading, PageTitle, Panel, SkeletonCards } from "../../src/components/kit";
import { Button, Chip, ErrorBanner, Field, Input, ui } from "../../src/components/ui";
import { WorkerScreen } from "../../src/components/WorkerScreen";
import { useWorkerData } from "../../src/contexts/WorkerDataContext";
import { api, apiErrorText } from "../../src/lib/api";
import { formatDate, formatDateTime, type Booking } from "../../src/lib/marketplace";
import { storeName } from "../../src/lib/shifts";
import { colors } from "../../src/theme/colors";

const SUPPORT_EMAIL = "support@shiftstarter.ca";

/** server/src/modules/disputes/disputes.schemas.ts */
const REASONS = [
  { value: "REWARDS_MISSING", label: "RxRewards missing" },
  { value: "PAY", label: "Pay wrong or late" },
  { value: "HOURS", label: "Hours wrong" },
  { value: "STORE", label: "Problem at the store" },
  { value: "OTHER", label: "Something else" },
] as const;
type Reason = (typeof REASONS)[number]["value"];

interface Report {
  id: string;
  bookingId: string;
  reasonLabel: string;
  description: string | null;
  status: "OPEN" | "UNDER_REVIEW" | "RESOLVED" | "REJECTED";
  resolutionNote: string | null;
  createdAt: string;
  shiftDate: string;
  storeName: string;
}

const STATUS = {
  OPEN: { label: "Sent", tone: "gold", icon: Clock },
  UNDER_REVIEW: { label: "In review", tone: "gold", icon: Clock },
  RESOLVED: { label: "Resolved", tone: "blue", icon: Check },
  REJECTED: { label: "No change", tone: "grey", icon: X },
} as const;

/** Mockups 29 and 29b. A report is always about one shift; anything else goes by email. */
export default function SupportScreen() {
  const params = useLocalSearchParams<{ bookingId?: string; reason?: string }>();
  const router = useRouter();
  const { bookings, loading } = useWorkerData();
  const [reports, setReports] = useState<Report[] | null>(null);
  const [bookingId, setBookingId] = useState<string | null>(params.bookingId ?? null);
  const [reason, setReason] = useState<Reason | null>(REASONS.find((r) => r.value === params.reason)?.value ?? null);
  const [text, setText] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Report | null>(null);

  const load = useCallback(async () => {
    try {
      setReports((await api<{ disputes: Report[] }>("/workers/me/disputes")).disputes);
    } catch (err) {
      setError(apiErrorText(err));
    }
  }, []);

  async function send() {
    if (!bookingId || !reason) return;
    setBusy(true);
    setError(null);
    try {
      const { dispute } = await api<{ dispute: Report }>("/workers/me/disputes", {
        method: "POST",
        body: { bookingId, reason, description: text.trim() },
      });
      setSent(dispute);
      setText("");
      void load();
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <WorkerScreen onRefresh={load} back={false}>
        <View style={styles.mark}>
          <Check size={34} color={colors.white} strokeWidth={2.6} />
        </View>
        <PageTitle title="Report sent" sub="A person reads every report. You'll get a notification when we reply, and the answer shows here." />
        <ReportCard r={sent} />
        <Button title="Done" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
      </WorkerScreen>
    );
  }

  // The shift the worker came from is first. Picking another one never moves the list.
  const from = params.bookingId;
  const listed = bookings.filter((b) => b.status !== "CANCELLED" || b.id === from);
  const near = [...listed.filter((b) => b.id === from), ...listed.filter((b) => b.id !== from)];
  const shifts = showAll ? near : near.slice(0, 4);
  const openCase = reports?.find((r) => r.bookingId === bookingId && (r.status === "OPEN" || r.status === "UNDER_REVIEW"));
  const ready = Boolean(bookingId && reason && text.trim().length >= 10 && !openCase);

  return (
    <WorkerScreen onRefresh={load}>
      <PageTitle title="Help and reports" sub="Pick the shift and tell us what happened. A person reads every report." />
      {loading ? (
        <SkeletonCards count={1} />
      ) : near.length === 0 && !bookingId ? (
        <Banner tone="blue" title="No shifts to report yet">
          Once you have a booked shift, you can report a problem with it here.
        </Banner>
      ) : (
        <>
          <Heading>Which shift?</Heading>
          <View accessibilityRole="radiogroup">
            {shifts.map((b) => (
              <ShiftChoice key={b.id} b={b} selected={b.id === bookingId} onPress={() => setBookingId(b.id)} />
            ))}
          </View>
          {!showAll && near.length > shifts.length ? (
            <Button title="Show more shifts" variant="ghost" onPress={() => setShowAll(true)} />
          ) : null}
          {openCase ? (
            <Banner tone="gold" icon={Clock} title="You already have an open report for this shift">
              We&apos;ll reply to it below. You can send another once it&apos;s answered.
            </Banner>
          ) : (
            <>
              <Heading>What&apos;s the issue?</Heading>
              <View style={ui.wrap}>
                {REASONS.map((r) => (
                  <Chip key={r.value} label={r.label} selected={reason === r.value} onPress={() => setReason(r.value)} />
                ))}
              </View>
              <Field label="What happened?" hint="Include times if you have them. Never include patient information.">
                <Input value={text} onChangeText={setText} multiline maxLength={2000} style={styles.multiline} />
              </Field>
              {error ? <ErrorBanner message={error} /> : null}
              <Button title="Send report" onPress={() => void send()} disabled={!ready} loading={busy} />
              {!ready ? (
                <Text style={styles.hint}>
                  {!bookingId ? "Choose a shift." : !reason ? "Choose the issue." : "Tell us a little about what happened."}
                </Text>
              ) : null}
            </>
          )}
        </>
      )}
      <Banner
        tone="blue"
        title="Not about a shift?"
        onPress={() =>
          void Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => setError(`Email us at ${SUPPORT_EMAIL}.`))
        }
      >
        {`Email ${SUPPORT_EMAIL}`}
      </Banner>
      <Text style={styles.hint}>For anything urgent on site, speak to the pharmacy first. In an emergency, call 911.</Text>
      {reports && reports.length > 0 ? (
        <>
          <Heading>Your reports</Heading>
          {reports.map((r) => (
            <ReportCard key={r.id} r={r} />
          ))}
        </>
      ) : null}
    </WorkerScreen>
  );
}

function ShiftChoice({ b, selected, onPress }: { b: Booking; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={onPress} style={styles.choice}>
      {selected ? (
        <View style={styles.dotOn}>
          <Check size={15} color={colors.white} strokeWidth={3} />
        </View>
      ) : (
        <Circle size={24} color={colors.gray[400]} />
      )}
      <Text style={[styles.choiceText, selected && styles.choiceOn]}>
        {storeName(b.shift)}, {formatDate(b.agreedStartAt)}
      </Text>
    </Pressable>
  );
}

function ReportCard({ r }: { r: Report }) {
  const s = STATUS[r.status];
  return (
    <Panel style={styles.gap}>
      <Badge label={s.label} tone={s.tone} icon={s.icon} />
      <Text style={styles.title}>{r.reasonLabel}</Text>
      <Text style={ui.small}>
        {r.storeName} · {formatDate(r.shiftDate)} · sent {formatDateTime(r.createdAt)}
      </Text>
      {r.description ? <Text style={ui.body}>{r.description}</Text> : null}
      {r.resolutionNote ? (
        <View style={styles.answer}>
          <Text style={styles.title}>Our answer</Text>
          <Text style={ui.body}>{r.resolutionNote}</Text>
        </View>
      ) : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 8 },
  mark: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.blue, alignItems: "center", justifyContent: "center" },
  choice: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, borderBottomWidth: 1, borderBottomColor: colors.line },
  choiceText: { flex: 1, fontSize: 15, color: colors.ink },
  choiceOn: { fontWeight: "700" },
  dotOn: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.blue, alignItems: "center", justifyContent: "center" },
  multiline: { minHeight: 120, textAlignVertical: "top", borderRadius: 18 },
  hint: { fontSize: 13, lineHeight: 19, color: colors.muted, textAlign: "center" },
  title: { fontSize: 15.5, fontWeight: "700", color: colors.ink },
  answer: { backgroundColor: colors.white, borderRadius: 12, padding: 12, gap: 4 },
});
