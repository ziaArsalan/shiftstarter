import { useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Text } from "../../../src/components/Text";
import { TermsEditor } from "../../../src/components/TermsEditor";
import {
  BackButton,
  Banner,
  BottomBar,
  Bullets,
  CheckRow,
  Heading,
  PageTitle,
  Panel,
  Row,
  SkeletonCards,
  StoreHeader,
  TotalRow,
  useTopInset,
} from "../../../src/components/kit";
import { Button, ErrorBanner, Field, Input, ui } from "../../../src/components/ui";
import { useWorkerData } from "../../../src/contexts/WorkerDataContext";
import { api, apiErrorText } from "../../../src/lib/api";
import { changeCount, diffTerms, shiftTerms, termsToForm, type Shift } from "../../../src/lib/marketplace";
import { dollars, dollarsFromCents, hoursLabel, isEmergency, rate, shiftPay } from "../../../src/lib/shifts";
import { colors } from "../../../src/theme/colors";

/** Review and apply (mockup 10), with "Propose different terms" kept from ADR-017. */
export default function ApplyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const top = useTopInset();
  const [shift, setShift] = useState<Shift | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api<{ shift: Shift }>(`/shifts/${encodeURIComponent(id)}`)
      .then((d) => active && setShift(d.shift))
      .catch((err) => active && setError(apiErrorText(err)));
    return () => {
      active = false;
    };
  }, [id]);

  if (shift) return <ApplyForm shift={shift} />;
  return (
    <View style={[ui.screen, ui.content, { paddingTop: top }]}>
      <BackButton />
      {error ? <ErrorBanner message={error} /> : <SkeletonCards count={2} />}
    </View>
  );
}

function ApplyForm({ shift }: { shift: Shift }) {
  const router = useRouter();
  const top = useTopInset();
  const { refresh } = useWorkerData();
  const posted = useMemo(() => shiftTerms(shift), [shift]);
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState("");
  const [proposing, setProposing] = useState(false);
  const [form, setForm] = useState(() => termsToForm(posted));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const diff = useMemo(() => diffTerms(posted, form), [posted, form]);
  const count = changeCount(diff.changes);
  const hasErrors = Object.keys(diff.errors).length > 0;
  const blocked = !confirmed || (proposing && (count === 0 || hasErrors));
  const licensed = shift.roleRequired === "PHARMACIST" || shift.roleRequired === "PHARMACY_TECHNICIAN";
  const terms = proposing && !hasErrors ? { ...posted, ...diff.changes } : posted;
  const pay = dollars(shiftPay(terms));

  async function send() {
    if (blocked) return;
    setBusy(true);
    setError(null);
    try {
      const { application } = await api<{ application: { id: string } }>(
        `/shifts/${encodeURIComponent(shift.id)}/applications`,
        {
          method: "POST",
          body: {
            coverNote: message.trim() || undefined,
            ...(proposing ? { changes: diff.changes, changeNote: reason.trim() || undefined } : {}),
          },
        },
      );
      await refresh();
      router.replace({ pathname: "/(worker)/application/[id]", params: { id: application.id, sent: "1" } });
    } catch (err) {
      setError(apiErrorText(err));
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={ui.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={[ui.content, { paddingTop: top }]} keyboardShouldPersistTaps="handled">
        <BackButton />
        <PageTitle eyebrow="Review & apply" title="Confirm your application" />
        <Panel>
          <StoreHeader shift={shift} />
        </Panel>

        <Heading>Pay breakdown</Heading>
        <View>
          <Row label={`${rate(terms)} × ${hoursLabel(terms)}`} value={pay} />
          <Row label="Your fees" value="$0" />
          <TotalRow label={proposing && count > 0 ? "If they accept your terms" : "You receive"} value={pay} />
        </View>
        {shift.totalRewardCents > 0 && (
          <Banner tone="gold" title={`You'll earn ${dollarsFromCents(shift.totalRewardCents)} RxRewards`}>
            Separate from your pay. Added once the shift is complete and the pharmacy&apos;s payment goes through.
          </Banner>
        )}

        <Field label="Message to the pharmacy (optional)">
          <Input value={message} onChangeText={setMessage} multiline maxLength={2000} style={styles.multiline} />
        </Field>

        <Button
          title={proposing ? "Keep the posted terms" : "Propose different terms"}
          variant="secondary"
          onPress={() => {
            setProposing((v) => !v);
            setForm(termsToForm(posted));
          }}
        />
        {proposing && (
          <Panel style={styles.terms}>
            <Text style={ui.body}>
              The pharmacy can accept (you&apos;re booked), make a counter offer, or decline. If they decline, you stay in
              the running at the posted terms.
            </Text>
            <TermsEditor reference={posted} value={form} onChange={setForm} diff={diff} />
            <Field label="Why these changes? (optional)">
              <Input value={reason} onChangeText={setReason} multiline maxLength={1000} style={styles.multiline} />
            </Field>
            <Text style={ui.small}>
              {hasErrors
                ? "Fix the highlighted fields."
                : count === 0
                  ? "Change at least one term."
                  : `${count} term${count === 1 ? "" : "s"} changed`}
            </Text>
          </Panel>
        )}

        <Heading>Before you confirm</Heading>
        <Bullets items={["The pharmacy reviews applicants and confirms. Applying isn't a booking yet."]} />
        <CheckRow
          checked={confirmed}
          onPress={() => setConfirmed((v) => !v)}
          label={licensed ? "My licence is active and I can work this full shift." : "I can work this full shift."}
        />
        {error && <ErrorBanner message={error} />}
      </ScrollView>
      <BottomBar note="You'll see the pharmacy's decision in Alerts.">
        <Button
          title={proposing ? "Send with my terms" : "Send application"}
          variant={isEmergency(shift) ? "emergency" : "primary"}
          onPress={() => void send()}
          loading={busy}
          disabled={blocked}
          style={styles.cta}
        />
      </BottomBar>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  // White, so the grey inputs stand out.
  terms: { gap: 14, backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.line },
  multiline: { minHeight: 80, textAlignVertical: "top" },
  cta: { minHeight: 56 },
});
