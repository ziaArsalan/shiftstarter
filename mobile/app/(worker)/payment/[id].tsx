import { useCallback, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Check, Clock, Wallet, X } from "lucide-react-native";
import { Banner, PageTitle, Panel, Row, SkeletonCards, Timeline, TotalRow, type Step } from "../../../src/components/kit";
import { Button, ErrorBanner } from "../../../src/components/ui";
import { WorkerScreen } from "../../../src/components/WorkerScreen";
import { PayoutSetup, usePayouts } from "../../../src/features/PayoutSetup";
import { PAY_STAGE, payCents, reimbursementCents, totalPayCents, useBooking } from "../../../src/lib/bookings";
import { bookingTerms, endSentence, formatDate, formatDateTime, type Booking } from "../../../src/lib/marketplace";
import { dollarsFromCents, hoursLabel, rate, storeName } from "../../../src/lib/shifts";

/** Mockup 20. Real dates only: no promised number of days and no bank digits, because we have neither. */
export default function PaymentTrackingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { booking: b, error, load: loadBooking } = useBooking(id);
  const { payouts, load: loadPayouts } = usePayouts();
  const [setupError, setSetupError] = useState<string | null>(null);
  const load = useCallback(() => Promise.all([loadBooking(), loadPayouts()]), [loadBooking, loadPayouts]);

  if (!b) {
    return <WorkerScreen onRefresh={load}>{error ? <ErrorBanner message={error} /> : <SkeletonCards count={2} />}</WorkerScreen>;
  }
  const t = bookingTerms(b);
  const stage = b.payStage ?? "NOT_TRACKED";
  const amount = dollarsFromCents(totalPayCents(b));
  const needsSetup = payouts?.enabled && payouts.status !== "READY" && !["PAID", "NO_PAYMENT", "REVERSED", "NOT_TRACKED"].includes(stage);
  const title = {
    NOT_TRACKED: "Not paid through the app",
    WAITING_HOURS: `${amount}, waiting for your hours`,
    IN_REVIEW: `${amount}, being reviewed`,
    PROCESSING: `${amount} is processing`,
    RECEIVED: `${amount} is on its way`,
    PAID: `${amount} sent`,
    NO_PAYMENT: "No payment for this shift",
    REVERSED: "This pay was reversed",
  }[stage];

  return (
    <WorkerScreen onRefresh={load}>
      <PageTitle eyebrow="Payment tracking" title={title} sub={`${storeName(b.shift)} · ${formatDate(t.startAt)} · ${hoursLabel(t)}`} />
      {setupError ? <ErrorBanner message={setupError} /> : null}
      {needsSetup ? <PayoutSetup payouts={payouts} onError={setSetupError} /> : null}
      {stage === "NOT_TRACKED" ? (
        <Banner tone="blue" title="Pay for this shift isn't in the app">
          {PAY_STAGE.NOT_TRACKED.text}
        </Banner>
      ) : (
        <Timeline steps={stepsFor(b, amount, Boolean(needsSetup))} />
      )}
      <Panel>
        <Row label={`Pay ${rate(t)} × ${hoursLabel(t)}`} value={dollarsFromCents(payCents(b))} />
        {reimbursementCents(b) > 0 ? <Row label="Travel and accommodation" value={dollarsFromCents(reimbursementCents(b))} /> : null}
        <Row label="Your fees" value="$0" />
        <TotalRow label="Total pay" value={amount} />
      </Panel>
      {b.reward?.status === "PENDING" || b.reward?.status === "AVAILABLE" ? (
        <Banner tone="gold" title="RxRewards are separate" onPress={() => router.navigate("/(worker)/(tabs)/rewards")}>
          {`+${dollarsFromCents(b.reward.cents)} for this shift goes to your Hub Wallet, never into your pay.`}
        </Banner>
      ) : null}
      <Button
        title="Payment late or wrong? Report it"
        variant="ghost"
        onPress={() => router.push({ pathname: "/(worker)/support", params: { bookingId: b.id, reason: "PAY" } })}
      />
    </WorkerScreen>
  );
}

function stepsFor(b: Booking, amount: string, needsSetup: boolean): Step[] {
  const p = b.payment!;
  const stage = b.payStage;
  const done: Step = { title: "Shift completed", text: b.completedAt ? formatDateTime(b.completedAt) : "Done", state: "done", icon: Check };
  if (stage === "NO_PAYMENT") {
    return [done, { title: "Reviewed: no payment", text: PAY_STAGE.NO_PAYMENT.text, state: "stopped", icon: X }];
  }
  const hours: Step = {
    title: "Hours confirmed",
    text: p.confirmedAt
      ? `${formatDateTime(p.confirmedAt)}${p.autoConfirmed ? ", automatically" : ""}`
      : stage === "IN_REVIEW"
        ? "The pharmacy questioned the hours. ShiftStarter is reviewing them."
        : `The pharmacy has until ${formatDateTime(p.confirmBy)}, then they confirm automatically.`,
    state: p.confirmedAt ? "done" : "now",
    icon: Clock,
  };
  if (stage === "REVERSED") return [done, hours, { title: "Reversed", text: PAY_STAGE.REVERSED.text, state: "stopped", icon: X }];
  const received = stage === "RECEIVED" || stage === "PAID";
  return [
    done,
    hours,
    {
      title: "Pharmacy's payment received",
      text: p.receivedAt ? formatDateTime(p.receivedAt) : "This also releases your RxRewards.",
      state: received ? "done" : p.confirmedAt ? "now" : "later",
      icon: Wallet,
    },
    {
      title: stage === "PAID" ? `${amount} sent to you` : `${amount} to you`,
      text:
        stage === "PAID"
          ? `${p.sentAt ? `${endSentence(formatDateTime(p.sentAt))} ` : ""}Your bank decides when it shows in your account.`
          : needsSetup
            ? "Waiting for you to set up payouts."
            : received
              ? "We're sending it to your payout account."
              : "Sent once the pharmacy's payment is in.",
      state: stage === "PAID" ? "done" : received ? "now" : "later",
      icon: Wallet,
    },
  ];
}
