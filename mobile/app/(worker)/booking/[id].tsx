import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Calendar, Check, Clock, FileText, MapPin, Navigation, Star, Wallet, X } from "lucide-react-native";
import { Text } from "../../../src/components/Text";
import {
  Badge,
  Banner,
  BottomBar,
  Heading,
  PageTitle,
  Panel,
  Row,
  SkeletonCards,
  StoreHeader,
  Timeline,
  TotalRow,
  type Step,
} from "../../../src/components/kit";
import { Button, ErrorBanner } from "../../../src/components/ui";
import { WorkerScreen } from "../../../src/components/WorkerScreen";
import { useWorkerData } from "../../../src/contexts/WorkerDataContext";
import { RateShift } from "../../../src/features/RateShift";
import { BookingChangeRequest } from "../../../src/features/ShiftCards";
import { api, apiErrorText } from "../../../src/lib/api";
import {
  openDirections,
  PAY_STAGE,
  payCents,
  reimbursementCents,
  rewardParts,
  totalPayCents,
  useBooking,
  useNow,
} from "../../../src/lib/bookings";
import { bookingTerms, endSentence, formatDateTime, formatTime, type Booking } from "../../../src/lib/marketplace";
import { readLocation } from "../../../src/lib/location";
import { isLicensed } from "../../../src/lib/registration";
import { dayLabel, dollarsFromCents, hoursLabel, rate, startsIn, storeName, timeRange } from "../../../src/lib/shifts";
import { colors } from "../../../src/theme/colors";

const HOUR = 3_600_000;

/** One booking through its whole life: booked (mockup 15), check-in (16), on shift (17) and receipt (26). */
export default function BookingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { booking: b, error, load, setBooking } = useBooking(id);
  const { refresh } = useWorkerData();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function act(action: "CHECK_IN" | "CANCEL") {
    setBusy(true);
    setProblem(null);
    try {
      const location = action === "CHECK_IN" ? await readLocation() : undefined;
      const r = await api<{ booking: Booking }>(`/bookings/${id}`, { method: "PATCH", body: { action, location } });
      setBooking(r.booking);
    } catch (err) {
      setProblem(apiErrorText(err));
      void load();
    } finally {
      setBusy(false);
      void refresh();
    }
  }

  if (!b) {
    return <WorkerScreen onRefresh={load}>{error ? <ErrorBanner message={error} /> : <SkeletonCards count={2} />}</WorkerScreen>;
  }

  const canCheckIn = b.allowedActions.includes("CHECK_IN");
  const bottom = canCheckIn ? (
    <BottomBar note={`${endSentence(`It's ${formatTime(new Date().toISOString())}`)} Check in when you're at the store.`}>
      <Button title="I've arrived, check in" onPress={() => void act("CHECK_IN")} loading={busy} style={styles.cta} />
    </BottomBar>
  ) : b.status === "CHECKED_IN" ? (
    <CheckOutBar b={b} />
  ) : undefined;

  return (
    <WorkerScreen onRefresh={load} bottom={bottom}>
      {problem ? <ErrorBanner message={problem} /> : null}
      {b.status === "CHECKED_IN" ? (
        <OnShift b={b} />
      ) : b.status === "COMPLETED" ? (
        <Receipt b={b} onRated={setBooking} />
      ) : b.status === "CONFIRMED" ? (
        <Booked b={b} canCheckIn={canCheckIn} busy={busy} onCancel={() => void act("CANCEL")} onChanged={() => void Promise.all([load(), refresh()])} />
      ) : (
        <Closed b={b} />
      )}
    </WorkerScreen>
  );
}

function MessageButton({ b }: { b: Booking }) {
  const router = useRouter();
  const n = b.unreadMessages ?? 0;
  return (
    <Button
      title={n > 0 ? `Message the pharmacy (${n} new)` : "Message the pharmacy"}
      variant="secondary"
      onPress={() => router.push({ pathname: "/(worker)/messages/[id]", params: { id: b.id } })}
    />
  );
}

function StoreLine({ b }: { b: Booking }) {
  const t = bookingTerms(b);
  return <StoreHeader shift={b.shift} sub={`${dayLabel(t.startAt)} · ${timeRange(t)} · ${b.shift.location.city}`} />;
}

function PayRows({ b }: { b: Booking }) {
  const t = bookingTerms(b);
  const extra = reimbursementCents(b);
  return (
    <>
      <Row label={`Pay ${rate(t)} × ${hoursLabel(t)}`} value={dollarsFromCents(payCents(b))} />
      {extra > 0 ? <Row label="Travel and accommodation" value={dollarsFromCents(extra)} /> : null}
      <Row label="Your fees" value="$0" />
      <TotalRow label="Shift pay" value={dollarsFromCents(totalPayCents(b))} />
    </>
  );
}

function RewardNote({ b }: { b: Booking }) {
  return (
    <Banner tone="gold" title={`+${dollarsFromCents(b.totalRewardCents)} RxRewards, on top of your pay`}>
      {`${rewardParts(b)}. Added once the shift is complete and the pharmacy's payment goes through.`}
    </Banner>
  );
}

function Booked({
  b,
  canCheckIn,
  busy,
  onCancel,
  onChanged,
}: {
  b: Booking;
  canCheckIn: boolean;
  busy: boolean;
  onCancel: () => void;
  onChanged: () => void;
}) {
  const router = useRouter();
  const now = useNow();
  const t = bookingTerms(b);
  const l = b.shift.location;
  const start = new Date(t.startAt);
  const started = start <= now;
  const opens = new Date(start.getTime() - HOUR).toISOString();
  const licensed = isLicensed(b.shift.roleRequired);

  const confirmCancel = () =>
    Alert.alert("Cancel this booking?", "The shift will be closed and the pharmacy notified. This can't be undone.", [
      { text: "Keep booking", style: "cancel" },
      { text: "Cancel booking", style: "destructive", onPress: onCancel },
    ]);

  const steps: Step[] = [
    { title: "Booked", text: formatDateTime(b.confirmedAt), state: "done", icon: Calendar },
    {
      title: "Check in at the store",
      text: canCheckIn ? "You can check in now." : `Opens ${formatDateTime(opens)}, an hour before the start.`,
      state: "now",
      icon: MapPin,
    },
    { title: "Complete the shift", text: endSentence(`Check out when you finish. The shift ends at ${formatTime(t.endAt)}`), state: "later", icon: Clock },
    { title: `Pay, ${dollarsFromCents(totalPayCents(b))}`, text: "After the shift is complete.", state: "later", icon: Wallet },
    {
      title: `RxRewards, ${dollarsFromCents(b.totalRewardCents)}`,
      text: "Added once the shift is complete and the pharmacy's payment goes through.",
      state: "reward",
      icon: Star,
    },
  ];

  return (
    <>
      {canCheckIn ? (
        <PageTitle
          eyebrow={`Shift day · ${dayLabel(t.startAt)}`}
          title={started ? `Started at ${formatTime(t.startAt)}` : `Starts at ${formatTime(t.startAt)}`}
          sub={started ? "Check in as soon as you arrive." : (startsIn(t.startAt, now) ?? undefined)}
        />
      ) : (
        <PageTitle eyebrow={`Booked · ${dayLabel(t.startAt)}`} title={storeName(b.shift)} />
      )}
      <BookingChangeRequest b={b} onChanged={onChanged} />
      <Panel style={styles.gap}>
        <StoreLine b={b} />
        <View>
          <Row label="Address" value={[l.addressLine1, l.addressLine2, l.city].filter(Boolean).join(", ")} />
          <Row label="Assistant on site" value={t.assistantOnSite ? "Yes" : "No"} />
          <Row label="Technician on site" value={t.technicianOnSite ? "Yes" : "No"} />
          {canCheckIn ? <Row label="Bring" value={licensed ? "Photo ID and licence card" : "Photo ID"} /> : null}
          <PayRows b={b} />
        </View>
      </Panel>
      <Button title="Directions" variant="secondary" onPress={() => openDirections(b)} />
      <MessageButton b={b} />
      {canCheckIn ? (
        <Banner tone="blue" icon={Navigation} title="Check in when you arrive">
          The pharmacy sees your check-in time and, if you allow it, where you checked in. Your location is read once. You can
          check in without it.
        </Banner>
      ) : (
        <>
          <RewardNote b={b} />
          <Heading>Your shift journey</Heading>
          <Timeline steps={steps} />
        </>
      )}
      {b.allowedActions.includes("CANCEL") ? (
        <Panel style={styles.gap}>
          <Text style={styles.strong}>Need to cancel?</Text>
          <Text style={styles.body}>
            Cancel as early as you can so the pharmacy can find someone else. You can&apos;t cancel here once the shift has started.
          </Text>
          <Button title="Cancel booking" variant="danger" onPress={confirmCancel} loading={busy} />
        </Panel>
      ) : null}
      <Button
        title="Report a problem"
        variant="ghost"
        onPress={() => router.push({ pathname: "/(worker)/support", params: { bookingId: b.id } })}
      />
    </>
  );
}

function CheckOutBar({ b }: { b: Booking }) {
  const router = useRouter();
  const now = useNow();
  const ready = new Date(b.agreedStartAt) <= now;
  const early = now < new Date(b.agreedEndAt);
  return (
    <BottomBar
      note={
        !ready
          ? endSentence(`You can check out after the shift starts at ${formatTime(b.agreedStartAt)}`)
          : early
            ? endSentence(`The shift ends at ${formatTime(b.agreedEndAt)}`)
            : undefined
      }
    >
      <Button
        title="Check out"
        disabled={!ready}
        onPress={() => router.push({ pathname: "/(worker)/checkout/[id]", params: { id: b.id } })}
        style={styles.cta}
      />
    </BottomBar>
  );
}

function OnShift({ b }: { b: Booking }) {
  const router = useRouter();
  const now = useNow();
  const t = bookingTerms(b);
  const start = new Date(t.startAt).getTime();
  const length = new Date(t.endAt).getTime() - start;
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(b.checkedInAt ?? t.startAt).getTime()) / 60_000));
  // Pay counts from the agreed start to the agreed end, not from check-in.
  const part = Math.min(1, Math.max(0, (now.getTime() - start) / length));
  const clock = `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
  return (
    <>
      <Badge label="On shift" tone="blue" icon={Clock} />
      <PageTitle
        title={storeName(b.shift)}
        sub={`Checked in ${formatTime(b.checkedInAt ?? t.startAt)} · shift ends ${formatTime(t.endAt)}`}
      />
      <View style={styles.dark}>
        <Text style={styles.darkLabel}>Time since check-in</Text>
        <Text style={styles.clock} accessibilityLabel={`${Math.floor(minutes / 60)} hours ${minutes % 60} minutes`}>
          {clock}
        </Text>
        <Text style={styles.darkText}>Agreed shift: {hoursLabel(t)}</Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${part * 100}%` }]} />
        </View>
        <View style={styles.between}>
          <Text style={styles.darkText}>Earned so far</Text>
          <Text style={styles.darkStrong}>about {dollarsFromCents(Math.round((payCents(b) * part) / 100) * 100)}</Text>
        </View>
      </View>
      <Panel>
        <PayRows b={b} />
      </Panel>
      <RewardNote b={b} />
      <MessageButton b={b} />
      <Button
        title="Report an issue"
        variant="secondary"
        onPress={() => router.push({ pathname: "/(worker)/support", params: { bookingId: b.id } })}
      />
      <Text style={styles.small}>For anything urgent on site, speak to the pharmacy first.</Text>
    </>
  );
}

function Receipt({ b, onRated }: { b: Booking; onRated: (b: Booking) => void }) {
  const router = useRouter();
  const t = bookingTerms(b);
  const stage = b.payStage ?? "NOT_TRACKED";
  const params = { id: b.id };
  return (
    <>
      <PageTitle eyebrow="Shift receipt" title={storeName(b.shift)} />
      <Panel style={styles.gap}>
        <StoreLine b={b} />
        <View>
          <Row label="Checked in" value={b.checkedInAt ? formatDateTime(b.checkedInAt) : "Not recorded"} />
          <Row label="Checked out" value={b.completedAt ? formatDateTime(b.completedAt) : "Not recorded"} />
          <Row label="Agreed hours" value={hoursLabel(t)} />
          <PayRows b={b} />
          <Row label="Pay status" value={PAY_STAGE[stage].label} />
          <Row
            label="Hours"
            value={
              b.payment?.confirmedAt
                ? b.payment.autoConfirmed
                  ? "Confirmed automatically"
                  : "Confirmed"
                : b.payment
                  ? "Not confirmed yet"
                  : "Not confirmed in the app"
            }
          />
          <Row label="Receipt number" value={`SS-${b.id.slice(-8).toUpperCase()}`} />
        </View>
      </Panel>
      <Text style={styles.body}>{PAY_STAGE[stage].text}</Text>
      {b.reward && b.reward.status !== "NONE" ? (
        <Banner
          tone="gold"
          title={
            b.reward.status === "REVERSED"
              ? "RxRewards reversed"
              : `+${dollarsFromCents(b.reward.cents)} RxRewards ${b.reward.status === "PENDING" ? "pending" : "in your Hub Wallet"}`
          }
          onPress={() =>
            b.reward?.status === "PENDING"
              ? router.push({ pathname: "/(worker)/reward/[id]", params })
              : router.navigate("/(worker)/(tabs)/rewards")
          }
        >
          {b.reward.status === "REVERSED"
            ? "The pharmacy's payment for this shift was reversed."
            : b.reward.status === "PENDING"
              ? "Added once the pharmacy's payment goes through."
              : "Separate from your pay."}
        </Banner>
      ) : null}
      <RateShift b={b} onRated={onRated} />
      {stage !== "NOT_TRACKED" ? (
        <Button title="Track payment" onPress={() => router.push({ pathname: "/(worker)/payment/[id]", params })} />
      ) : null}
      <MessageButton b={b} />
      <Button
        title="Report a problem"
        variant="secondary"
        onPress={() => router.push({ pathname: "/(worker)/support", params: { bookingId: b.id } })}
      />
    </>
  );
}

function Closed({ b }: { b: Booking }) {
  const router = useRouter();
  const cancelled = b.status === "CANCELLED";
  return (
    <>
      <Badge label={cancelled ? "Cancelled" : "No-show"} tone="red" icon={X} />
      <PageTitle
        title={storeName(b.shift)}
        sub={
          cancelled
            ? "This booking was cancelled. You won't be paid for it, and it earns no RxRewards."
            : "The pharmacy reported that this shift wasn't worked."
        }
      />
      <Panel style={styles.gap}>
        <StoreLine b={b} />
        <Timeline
          steps={[
            { title: "Booked", text: formatDateTime(b.confirmedAt), state: "done", icon: FileText },
            {
              title: cancelled ? "Cancelled" : "No-show",
              text: b.cancelledAt ? formatDateTime(b.cancelledAt) : "This booking is closed.",
              state: "stopped",
              icon: cancelled ? X : Check,
            },
          ]}
        />
      </Panel>
      <Button title="Find another shift" onPress={() => router.navigate("/(worker)/(tabs)/shifts/find")} />
      <Button
        title="Report a problem"
        variant="secondary"
        onPress={() => router.push({ pathname: "/(worker)/support", params: { bookingId: b.id } })}
      />
    </>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  cta: { minHeight: 56 },
  strong: { fontSize: 16, fontWeight: "700", color: colors.ink },
  body: { fontSize: 14.5, lineHeight: 21, color: colors.muted },
  small: { fontSize: 13, color: colors.muted, textAlign: "center" },
  between: { flexDirection: "row", justifyContent: "space-between", alignSelf: "stretch", gap: 12 },
  dark: { backgroundColor: colors.ink, borderRadius: 22, padding: 22, gap: 8, alignItems: "center" },
  darkLabel: { color: "#C9CCD3", fontSize: 14, fontWeight: "700" },
  darkText: { color: "#E1E3E8", fontSize: 14 },
  darkStrong: { color: colors.white, fontSize: 14, fontWeight: "800" },
  clock: { color: colors.white, fontSize: 52, lineHeight: 60, fontWeight: "800", letterSpacing: -1 },
  track: { height: 9, borderRadius: 5, backgroundColor: "#33343B", overflow: "hidden", alignSelf: "stretch", marginTop: 6 },
  fill: { height: 9, borderRadius: 5, backgroundColor: colors.azure },
});
