import { useCallback, useEffect, useState } from "react";
import { AppState, Linking, StyleSheet } from "react-native";
import { Clock, Wallet } from "lucide-react-native";
import { Banner, Panel } from "../components/kit";
import { Text } from "../components/Text";
import { Button } from "../components/ui";
import { api, apiErrorText } from "../lib/api";
import { dollarsFromCents } from "../lib/shifts";
import { colors } from "../theme/colors";

/** GET /workers/me/payouts */
export interface Payouts {
  /** False while payments are switched off on the server. */
  enabled: boolean;
  /** CHECKING: nothing left for the worker to do, Stripe is verifying. */
  status: "NOT_STARTED" | "INCOMPLETE" | "CHECKING" | "READY";
  waitingCents: number;
  /** Missing on an older server; null when Stripe couldn't be reached. */
  bank?: { bankName: string | null; last4: string } | null;
}

const CHECK_EVERY_MS = 10_000;

export function usePayouts() {
  const [payouts, setPayouts] = useState<Payouts | null>(null);
  const load = useCallback(async () => {
    // Only decides whether the setup prompt shows; the screen's own data reports connection problems.
    const next = await api<Payouts>("/workers/me/payouts").catch(() => null);
    if (next) setPayouts(next);
  }, []);
  const status = payouts?.enabled ? payouts.status : null;
  useEffect(() => {
    if (status === null || status === "READY") return;
    // Back from Stripe's page in the browser: this screen never lost focus, so ask again.
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void load();
    });
    const timer = status === "CHECKING" ? setInterval(() => void load(), CHECK_EVERY_MS) : undefined;
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [status, load]);
  return { payouts, load };
}

/** Bank details are typed only on Stripe's page, which opens in the browser. */
export function PayoutSetup({ payouts, onError }: { payouts: Payouts; onError: (message: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const ready = payouts.status === "READY";

  async function open() {
    setBusy(true);
    onError(null);
    try {
      const { url } = await api<{ url: string }>(`/workers/me/payouts/${ready ? "manage" : "setup"}`, { method: "POST" });
      await Linking.openURL(url);
    } catch (err) {
      onError(apiErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (ready) {
    const bank = payouts.bank;
    return (
      <>
        <Banner tone="blue" icon={Wallet} title="Payouts are set up">
          {bank ? `Your pay goes to ${bank.bankName ?? "your bank account"} ending in ${bank.last4}.` : "Your pay is sent to the account you gave Stripe."}
        </Banner>
        {/* An older server has no page for this. */}
        {bank !== undefined ? <Button title="Manage on Stripe" variant="ghost" onPress={() => void open()} loading={busy} /> : null}
      </>
    );
  }

  if (payouts.status === "CHECKING") {
    return (
      <Banner tone="blue" icon={Clock} title="Stripe is checking your details">
        This usually takes a few minutes. You don&apos;t need to do anything, and this screen updates by itself.
      </Banner>
    );
  }

  return (
    <Panel style={styles.gap}>
      <Text style={styles.title}>{payouts.status === "INCOMPLETE" ? "Stripe needs something more from you" : "Set up payouts to get paid"}</Text>
      <Text style={styles.text}>
        {payouts.waitingCents > 0 ? `${dollarsFromCents(payouts.waitingCents)} is waiting for you. ` : ""}
        You enter your bank details on a secure Stripe page in your browser. Then come back to the app.
      </Text>
      <Button title="Continue to Stripe" onPress={() => void open()} loading={busy} />
    </Panel>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  title: { fontSize: 16.5, fontWeight: "800", color: colors.ink },
  text: { fontSize: 14.5, lineHeight: 21, color: colors.muted },
});
