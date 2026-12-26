import { useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Clock } from "lucide-react-native";
import { Banner, BottomBar, CheckRow, PageTitle, Panel, Row, SkeletonCards, TotalRow } from "../../../src/components/kit";
import { Button, ErrorBanner } from "../../../src/components/ui";
import { WorkerScreen } from "../../../src/components/WorkerScreen";
import { useWorkerData } from "../../../src/contexts/WorkerDataContext";
import { api, apiErrorText } from "../../../src/lib/api";
import { payCents, reimbursementCents, rewardParts, totalPayCents, useBooking, useNow } from "../../../src/lib/bookings";
import { bookingTerms, formatTime } from "../../../src/lib/marketplace";
import { dollarsFromCents, hoursLabel, rate, storeName, timeRange } from "../../../src/lib/shifts";

/** Mockup 18. Pay uses the agreed hours (ADR-019), so nothing here can be edited; a difference is reported. */
export default function CheckOutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const now = useNow();
  const { refresh } = useWorkerData();
  const { booking: b, error, load } = useBooking(id);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setProblem(null);
    try {
      await api(`/bookings/${id}`, { method: "PATCH", body: { action: "COMPLETE" } });
      void refresh();
      router.dismissTo({ pathname: "/(worker)/booking/[id]", params: { id } });
      router.push({ pathname: "/(worker)/completed/[id]", params: { id } });
    } catch (err) {
      setProblem(apiErrorText(err));
      setBusy(false);
      void load();
    }
  }

  if (!b) {
    return <WorkerScreen onRefresh={load}>{error ? <ErrorBanner message={error} /> : <SkeletonCards count={2} />}</WorkerScreen>;
  }
  const t = bookingTerms(b);
  const open = b.status === "CHECKED_IN";
  const early = open && now < new Date(t.endAt);

  return (
    <WorkerScreen
      onRefresh={load}
      bottom={
        open ? (
          <BottomBar>
            <Button title="Submit and check out" onPress={() => void submit()} disabled={!agreed} loading={busy} />
          </BottomBar>
        ) : undefined
      }
    >
      <PageTitle eyebrow="End of shift" title="Check your shift" sub={storeName(b.shift)} />
      {problem ? <ErrorBanner message={problem} /> : null}
      {early ? (
        <Banner tone="gold" icon={Clock} title={`Your shift ends at ${formatTime(t.endAt)}`}>
          Checking out ends the shift now, and the pharmacy is told. You can&apos;t check back in.
        </Banner>
      ) : null}
      <Panel>
        <Row label="Checked in" value={b.checkedInAt ? formatTime(b.checkedInAt) : "Not recorded"} />
        <Row label="Checking out" value={formatTime(b.completedAt ?? now.toISOString())} />
        <Row label="Agreed shift" value={timeRange(t)} />
        <Row label={`Pay ${rate(t)} × ${hoursLabel(t)}`} value={dollarsFromCents(payCents(b))} />
        {reimbursementCents(b) > 0 ? (
          <Row label="Travel and accommodation" value={dollarsFromCents(reimbursementCents(b))} />
        ) : null}
        <Row label="Your fees" value="$0" />
        <TotalRow label="Shift pay" value={dollarsFromCents(totalPayCents(b))} />
      </Panel>
      <Banner tone="gold" title={`+${dollarsFromCents(b.totalRewardCents)} RxRewards`}>
        {`${rewardParts(b)}. Added once the pharmacy's payment goes through.`}
      </Banner>
      {open ? (
        <>
          <CheckRow
            checked={agreed}
            onPress={() => setAgreed((v) => !v)}
            label="I've finished this shift. I understand my pay uses the agreed hours above."
          />
          <Button
            title="Hours look wrong? Report it"
            variant="ghost"
            onPress={() => router.push({ pathname: "/(worker)/support", params: { bookingId: b.id, reason: "HOURS" } })}
          />
        </>
      ) : (
        <Banner tone="blue" title={b.status === "CONFIRMED" ? "Check in first, then you can check out" : "This shift is already closed"} />
      )}
    </WorkerScreen>
  );
}
