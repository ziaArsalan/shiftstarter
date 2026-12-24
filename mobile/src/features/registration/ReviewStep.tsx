import { useContext, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "../../components/Text";
import { Banner, CheckRow, Panel, Row } from "../../components/kit";
import { Field, Input, ui } from "../../components/ui";
import { api } from "../../lib/api";
import { documentsByType, documentSlots, formatPhone, isLicensed, isUsable } from "../../lib/registration";
import * as O from "../../lib/registrationOptions";
import { colors } from "../../theme/colors";
import { GoToStepContext } from "./goToStep";
import { StepFrame, type StepProps } from "./StepFrame";

const names = (list: Array<{ id: string; label: string }>, ids: string[]) =>
  ids.map((id) => list.find((x) => x.id === id)?.label ?? id).join(", ") || "None";

function Section({ title, step, children }: { title: string; step: number; children: ReactNode }) {
  const goTo = useContext(GoToStepContext);
  return (
    <Panel>
      <View style={styles.head}>
        <Text style={styles.title}>{title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${title}`} onPress={() => goTo(step)} hitSlop={14}>
          <Text style={ui.link}>Edit</Text>
        </Pressable>
      </View>
      {children}
    </Panel>
  );
}

/** 14 */
export function ReviewStep({ progress, next, reload }: StepProps) {
  const w = progress.worker;
  const [name, setName] = useState(w.fullName ?? "");
  const [agreed, setAgreed] = useState(false);
  const docs = documentsByType(w.credentials);
  const answers = new Map((w.legalDeclarations ?? []).map((d) => [d.questionKey, d.answer]));
  const time = [w.yearsExperience != null && `${w.yearsExperience} yr`, w.monthsExperience ? `${w.monthsExperience} mo` : false]
    .filter(Boolean)
    .join(" ");

  return (
    <StepFrame
      title="Review and submit"
      sub="Check everything before you send it to our team."
      label="Submit registration"
      disabled={!agreed || !name.trim()}
      onContinue={async () => {
        await api("/registration/submit", { method: "POST", body: { fullName: name.trim() } });
        await reload();
        next();
      }}
    >
      <Field label="Full name" hint="As it appears on your government ID.">
        <Input value={name} onChangeText={setName} textContentType="name" maxLength={120} />
      </Field>
      <Section title="You" step={2}>
        <Row label="Email" value={w.email} />
        <Row label="Province" value={names(O.PROVINCES, w.province ? [w.province] : [])} />
      </Section>
      <Section title="Role" step={3}>
        <Row label="Role" value={names(O.ROLES, [w.workerRole])} />
      </Section>
      <Section title="Legal questions" step={4}>
        {progress.legalQuestions.map((q) => (
          <Row key={q.key} label={q.text} value={answers.has(q.key) ? (answers.get(q.key) ? "Yes" : "No") : "Not answered"} />
        ))}
      </Section>
      {isLicensed(w.workerRole) ? (
        <Section title="Licence" step={5}>
          <Row label="Licensing body" value={w.licensingBody ?? "Not set"} />
          <Row label="Licence number" value={w.licenseNumber ?? "Not set"} />
        </Section>
      ) : w.workerRole === "PHARMACY_STUDENT" ? (
        <Section title="School" step={5}>
          <Row label="School" value={O.schoolLabel(w.school) ?? "Not set"} />
          <Row label="Program" value={O.programLabel(w.program) ?? "Not set"} />
          {w.graduationYear ? <Row label="Graduation" value={String(w.graduationYear)} /> : null}
        </Section>
      ) : null}
      <Section title="Home area" step={6}>
        <Row label="Address" value={[w.addressLine1, w.city, w.postalCode].filter(Boolean).join(", ") || "Not set"} />
      </Section>
      <Section title="Skills" step={7}>
        <Text style={ui.body}>{names(O.SKILLS, w.skills)}</Text>
      </Section>
      <Section title="Software" step={8}>
        <Text style={ui.body}>{names(O.SOFTWARE, w.knownSoftware)}</Text>
      </Section>
      <Section title="Languages" step={9}>
        <Text style={ui.body}>{names(O.LANGUAGES, w.languages)}</Text>
      </Section>
      <Section title="Experience" step={10}>
        <Row label="Time in pharmacy" value={time || "Not set"} />
        <Row label="Workplaces" value={names(O.EXPERIENCE_PLACES, w.experiencePlaces)} />
        <Row label="Work wanted" value={names(O.WORK_TYPES, w.workType)} />
      </Section>
      <Section title="Availability" step={11}>
        <Row label="Days" value={names(O.DAYS, w.availabilityDays)} />
        <Row label="Times" value={names(O.TIME_SLOTS, w.availabilityTimes)} />
        <Row label="Travel" value={w.travelDistanceKm ? names(O.TRAVEL_DISTANCES, [String(w.travelDistanceKm)]) : "Not set"} />
      </Section>
      <Section title="Contact" step={12}>
        <Row label="Mobile" value={w.phone ? formatPhone(w.phone) : "Not set"} />
        <Row label="Text alerts" value={w.smsConsent ? "Yes" : "No"} />
        <Row label="Email alerts" value={w.emailConsent ? "Yes" : "No"} />
      </Section>
      <Section title="Documents" step={13}>
        {documentSlots(w.workerRole).map((s) => (
          <Row
            key={s.key}
            label={s.label}
            value={isUsable(docs[s.key]) ? "Uploaded" : docs[s.key] ? "Upload again" : s.required ? "Missing" : "Not added"}
          />
        ))}
      </Section>
      <Banner tone="gold" title="Signup RxRewards">
        Added to your Hub Wallet once your registration is verified.
      </Banner>
      <CheckRow
        checked={agreed}
        onPress={() => setAgreed((v) => !v)}
        label="I confirm that everything above is accurate. I understand Shift Starter reviews my registration before I can apply for shifts."
      />
    </StepFrame>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  title: { fontSize: 16, fontWeight: "700", color: colors.ink },
});
