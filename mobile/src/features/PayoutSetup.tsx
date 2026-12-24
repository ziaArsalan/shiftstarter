import { useCallback, useState } from "react";
import { Linking, StyleSheet } from "react-native";
import { Wallet } from "lucide-react-native";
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
  status: "NOT_STARTED" | "INCOMPLETE" | "READY";
  waitingCents: number;
}

export function usePayouts() {
  const [payouts, setPayouts] = useState<Payouts | null>(null);
  const load = useCallback(async () => {
    // Only decides whether the setup prompt shows; the screen's own data reports connection problems.
    setPayouts(await api<Payouts>("/workers/me/payouts").catch(() => null));
  }, []);
  return { payouts, load };
}

/** Bank details are typed only on Stripe's page, which opens in the browser. */
export function PayoutSetup({ payouts, onError }: { payouts: Payouts; onError: (message: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  if (payouts.status === "READY") {
    return (
      <Banner tone="blue" icon={Wallet} title="Payouts are set up">
        Your pay is sent to the account you gave Stripe.
      </Banner>
    );
  }

  async function start() {
    setBusy(true);
    onError(null);
    try {
      const { url } = await api<{ url: string }>("/workers/me/payouts/setup", { method: "POST" });
      await Linking.openURL(url);
    } catch (err) {
      onError(apiErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel style={styles.gap}>
      <Text style={styles.title}>{payouts.status === "INCOMPLETE" ? "Finish setting up payouts" : "Set up payouts to get paid"}</Text>
      <Text style={styles.text}>
        {payouts.waitingCents > 0 ? `${dollarsFromCents(payouts.waitingCents)} is waiting for you. ` : ""}
        You enter your bank details on a secure Stripe page in your browser. Then come back to the app.
      </Text>
      <Button title="Continue to Stripe" onPress={() => void start()} loading={busy} />
    </Panel>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  title: { fontSize: 16.5, fontWeight: "800", color: colors.ink },
  text: { fontSize: 14.5, lineHeight: 21, color: colors.muted },
});
