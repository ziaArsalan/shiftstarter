import { StyleSheet, Switch, View } from "react-native";
import { Text } from "./Text";
import { colors } from "../theme/colors";
import {
  formatTermValue,
  type Terms,
  type TermsDiffResult,
  type TermsForm,
} from "../lib/marketplace";
import { Field, Input } from "./ui";

/**
 * Edit the negotiable terms (ADR-017) against a reference (posted terms or
 * the current booking terms). Each field shows the reference value and is
 * marked when it differs. Dates are typed as "YYYY-MM-DD HH:MM" in local time
 * (no native date-picker dependency in M3).
 */
export function TermsEditor({
  reference,
  referenceLabel = "Posted",
  value,
  onChange,
  diff,
}: {
  reference: Terms;
  referenceLabel?: string;
  value: TermsForm;
  onChange: (next: TermsForm) => void;
  diff: TermsDiffResult;
}) {
  const set = <K extends keyof TermsForm>(k: K, v: TermsForm[K]) => onChange({ ...value, [k]: v });
  const was = (key: keyof Terms) => `${referenceLabel}: ${formatTermValue(key, reference)}`;
  const mark = (changed: boolean) => (changed ? " • changed" : "");

  return (
    <View style={styles.wrap}>
      <Field
        label={`Hourly rate ($/h)${mark(diff.changes.hourlyRate !== undefined)}`}
        hint={was("hourlyRate")}
        error={diff.errors.hourlyRate}
      >
        <Input
          value={value.hourlyRate}
          onChangeText={(t) => set("hourlyRate", t)}
          keyboardType="decimal-pad"
          invalid={Boolean(diff.errors.hourlyRate)}
          accessibilityLabel="Hourly rate"
        />
      </Field>
      <Field
        label={`Start${mark(diff.changes.startAt !== undefined)}`}
        hint={`${was("startAt")} · format YYYY-MM-DD HH:MM`}
        error={diff.errors.startAt}
      >
        <Input
          value={value.startAt}
          onChangeText={(t) => set("startAt", t)}
          placeholder="YYYY-MM-DD HH:MM"
          autoCapitalize="none"
          autoCorrect={false}
          invalid={Boolean(diff.errors.startAt)}
          accessibilityLabel="Start date and time"
        />
      </Field>
      <Field
        label={`End${mark(diff.changes.endAt !== undefined)}`}
        hint={`${was("endAt")} · format YYYY-MM-DD HH:MM`}
        error={diff.errors.endAt}
      >
        <Input
          value={value.endAt}
          onChangeText={(t) => set("endAt", t)}
          placeholder="YYYY-MM-DD HH:MM"
          autoCapitalize="none"
          autoCorrect={false}
          invalid={Boolean(diff.errors.endAt)}
          accessibilityLabel="End date and time"
        />
      </Field>
      <ToggleRow
        label={`Assistant on site${mark(diff.changes.assistantOnSite !== undefined)}`}
        hint={was("assistantOnSite")}
        value={value.assistantOnSite}
        onChange={(v) => set("assistantOnSite", v)}
      />
      <ToggleRow
        label={`Technician on site${mark(diff.changes.technicianOnSite !== undefined)}`}
        hint={was("technicianOnSite")}
        value={value.technicianOnSite}
        onChange={(v) => set("technicianOnSite", v)}
      />
      <Field
        label={`Commute reimbursement, round trip ($)${mark(diff.changes.commuteReimbursementCents !== undefined)}`}
        hint={was("commuteReimbursementCents")}
        error={diff.errors.commute}
      >
        <Input
          value={value.commute}
          onChangeText={(t) => set("commute", t)}
          keyboardType="decimal-pad"
          placeholder="0.00"
          invalid={Boolean(diff.errors.commute)}
          accessibilityLabel="Commute reimbursement in dollars"
        />
      </Field>
      <Field
        label={`Accommodation reimbursement ($)${mark(diff.changes.accommodationReimbursementCents !== undefined)}`}
        hint={was("accommodationReimbursementCents")}
        error={diff.errors.accommodation}
      >
        <Input
          value={value.accommodation}
          onChangeText={(t) => set("accommodation", t)}
          keyboardType="decimal-pad"
          placeholder="0.00"
          invalid={Boolean(diff.errors.accommodation)}
          accessibilityLabel="Accommodation reimbursement in dollars"
        />
      </Field>
    </View>
  );
}

function ToggleRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleText}>
        <Text style={styles.toggleLabel}>{label}</Text>
        <Text style={styles.toggleHint}>{hint}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.blue, false: colors.gray[300] }}
        accessibilityLabel={label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  toggleText: { flex: 1 },
  toggleLabel: { fontSize: 13, fontWeight: "600", color: colors.gray[700] },
  toggleHint: { fontSize: 12, color: colors.gray[500] },
});
