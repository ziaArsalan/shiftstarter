import { useCallback, useState } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Text } from "../components/Text";
import { Card, ErrorBanner, ui } from "../components/ui";
import { api, apiErrorText } from "../lib/api";
import { endSentence, formatDateTime } from "../lib/marketplace";
import { colors } from "../theme/colors";

interface SameDay {
  available: boolean;
  until: string | null;
}

/** One tap: free for emergency shifts over the next 24 hours, or not. */
export function SameDaySwitch() {
  const [state, setState] = useState<SameDay | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      api<{ sameDay: SameDay }>("/workers/me/availability")
        .then((r) => setState(r.sameDay))
        .catch(() => undefined); // The screen's own list already reports connection problems.
    }, []),
  );

  async function change(available: boolean) {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ sameDay: SameDay }>("/workers/me/availability/same-day", { method: "PUT", body: { available } });
      setState(r.sameDay);
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (!state) return null;
  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <View style={styles.text}>
          <Text style={styles.title}>Available for same-day shifts</Text>
          <Text style={ui.small}>
            {state.available && state.until
              ? `${endSentence(`Until ${formatDateTime(state.until)}`)} Pharmacies with a shift in that time see one more available worker.`
              : "Turn this on to count as available for the next 24 hours."}
          </Text>
        </View>
        <Switch
          value={state.available}
          disabled={busy}
          onValueChange={(v) => void change(v)}
          trackColor={{ true: colors.blue, false: colors.gray[300] }}
          accessibilityLabel="Available for same-day shifts"
        />
      </View>
      {error ? <ErrorBanner message={error} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  text: { flex: 1, gap: 3 },
  title: { fontSize: 15, fontWeight: "700", color: colors.ink },
});
