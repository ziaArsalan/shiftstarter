import { useCallback, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Check, ChevronRight, Clock, ExternalLink, FileText, ShieldCheck, Star, X } from "lucide-react-native";
import { Text } from "../../src/components/Text";
import { BackButton, Badge, Banner, BottomBar, Heading, PageTitle, Panel, Timeline, useTopInset } from "../../src/components/kit";
import { Button, ErrorBanner, Loading, ui } from "../../src/components/ui";
import { useAuth } from "../../src/contexts/AuthContext";
import { apiErrorText } from "../../src/lib/api";
import { WEB_URL } from "../../src/lib/config";
import { WORKER_ROLE_LABELS } from "../../src/lib/marketplace";
import {
  canEditRegistration,
  documentsByType,
  documentSlots,
  getProgress,
  isLicensed,
  isUnderReview,
  type RegistrationProgress,
} from "../../src/lib/registration";
import { schoolLabel } from "../../src/lib/registrationOptions";
import { colors } from "../../src/theme/colors";

/** Mockup 3's checklist, grouping the 14 steps. */
const PARTS = [
  { title: "Account and role", text: "Email, province and role", steps: [1, 2, 3] },
  { title: "Legal questions and background", text: "For your role", steps: [4, 5] },
  { title: "Home area and contact", text: "Where you are and how to reach you", steps: [6, 12] },
  { title: "Skills and preferences", text: "Software, languages, experience, availability", steps: [7, 8, 9, 10, 11] },
  { title: "Documents", text: "Photo ID and anything your role needs", steps: [13] },
];

/** Registration status (mockups 3 and 4): what is left, what is being checked, and the outcome. */
export default function RegistrationStatusScreen() {
  const router = useRouter();
  const top = useTopInset();
  const { refreshMe } = useAuth();
  const [progress, setProgress] = useState<RegistrationProgress | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setProgress(await getProgress());
      setError(null);
    } catch (err) {
      setError(apiErrorText(err));
    }
    // Other screens decide "can apply" from this.
    void refreshMe();
  }, [refreshMe]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!progress && !error) return <Loading />;
  const status = progress?.registrationStatus;
  const editable = canEditRegistration(status);

  return (
    <View style={ui.screen}>
      <ScrollView
        contentContainerStyle={[ui.content, { paddingTop: top }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={colors.ink}
          />
        }
      >
        <BackButton />
        {error ? <ErrorBanner message={error} /> : null}
        {progress ? editable ? <Checklist progress={progress} /> : <Outcome progress={progress} /> : null}
      </ScrollView>
      {editable ? (
        <BottomBar>
          <Button
            title={status === "NEEDS_ATTENTION" ? "Fix and resubmit" : "Continue registration"}
            onPress={() => router.push("/(worker)/registration")}
            style={styles.cta}
          />
        </BottomBar>
      ) : null}
    </View>
  );
}

function Checklist({ progress }: { progress: RegistrationProgress }) {
  const router = useRouter();
  const done = new Set(progress.completedSteps);
  const finished = PARTS.filter((p) => p.steps.every((s) => done.has(s))).length;
  const fix = progress.registrationStatus === "NEEDS_ATTENTION";
  return (
    <>
      <PageTitle
        eyebrow="Registration"
        title={fix ? "Your registration needs a fix" : "Finish your registration"}
        sub={fix ? "Our team checked it and needs something from you." : "You can apply for shifts once our team has verified it."}
      />
      {fix ? <RejectedDocuments progress={progress} /> : null}
      <Panel style={styles.gap}>
        <View style={ui.row}>
          <Text style={[styles.title, styles.flex]}>{progress.percentComplete}% complete</Text>
          <Badge label={`${finished} of ${PARTS.length} done`} tone="blue" />
        </View>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${progress.percentComplete}%` }]} />
        </View>
      </Panel>
      <View>
        {PARTS.map((p) => {
          const next = p.steps.find((s) => !done.has(s));
          return (
            <Pressable
              key={p.title}
              accessibilityRole="button"
              accessibilityLabel={`${p.title}, ${next ? "not finished" : "done"}`}
              onPress={() => router.push({ pathname: "/(worker)/registration", params: { step: String(next ?? p.steps[0]) } })}
              style={({ pressed }) => [styles.part, pressed && styles.pressed]}
            >
              <View style={[styles.dot, !next && styles.dotDone]}>
                {next ? <FileText size={15} color={colors.gray[400]} /> : <Check size={16} color={colors.white} strokeWidth={3} />}
              </View>
              <View style={styles.flex}>
                <Text style={styles.title}>{p.title}</Text>
                <Text style={styles.hint}>{p.text}</Text>
              </View>
              <ChevronRight size={20} color={colors.gray[400]} />
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

function RejectedDocuments({ progress }: { progress: RegistrationProgress }) {
  const docs = documentsByType(progress.worker.credentials);
  const rejected = documentSlots(progress.worker.workerRole).filter((s) => docs[s.key]?.status === "REJECTED");
  if (rejected.length === 0) {
    return (
      <Banner tone="red" title="Check your answers">
        Our team&apos;s reason is in your Notifications. Correct it in the parts below, then submit again.
      </Banner>
    );
  }
  return (
    <>
      {rejected.map((s) => (
        <Banner key={s.key} tone="red" title={`Upload again: ${s.label}`}>
          {docs[s.key]?.rejectionReason ?? "This file wasn't accepted."}
        </Banner>
      ))}
    </>
  );
}

function Outcome({ progress }: { progress: RegistrationProgress }) {
  const { worker, registrationStatus: status } = progress;
  const licensed = isLicensed(worker.workerRole);
  const reviewing = isUnderReview(status);
  const verified = status === "VERIFIED";
  const what = licensed ? "licence" : "registration";
  const head = licensed
    ? {
        title: worker.licensingBody ?? "Licence",
        text: worker.licenseNumber ? `Licence No. ••••${worker.licenseNumber.slice(-4)}` : "",
      }
    : { title: WORKER_ROLE_LABELS[worker.workerRole], text: schoolLabel(worker.school) ?? "" };

  return (
    <>
      <PageTitle
        eyebrow="Verification"
        title={verified ? "You're verified" : reviewing ? "We're checking your registration" : "Your registration isn't active"}
        sub={
          verified
            ? "You can apply for shifts."
            : reviewing
              ? `Our team checks every ${what} by hand before a worker's first shift.`
              : "You can't apply for shifts right now. Check your email for a message from our team."
        }
      />
      <Panel style={styles.gap}>
        <View style={ui.row}>
          <View style={styles.shield}>
            <ShieldCheck size={22} color={colors.white} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.title}>{head.title}</Text>
            <Text style={styles.hint}>{[head.text, worker.fullName].filter(Boolean).join(" · ")}</Text>
          </View>
        </View>
        <View style={styles.badge}>
          <Badge
            label={verified ? "Verified" : reviewing ? "In review" : "Not active"}
            tone={verified ? "blue" : reviewing ? "gold" : "red"}
          />
        </View>
        <Timeline
          steps={[
            { title: "Details submitted", text: "All 14 steps are done.", state: "done", icon: Check },
            verified || reviewing
              ? {
                  title: "Manual check",
                  text: licensed
                    ? "Our team confirms your licence against the college register and checks your documents."
                    : "Our team checks your details and documents.",
                  state: verified ? "done" : "now",
                  icon: Clock,
                }
              : { title: "Manual check", text: "Our team didn't approve this registration.", state: "stopped", icon: X },
            ...(verified || reviewing
              ? [
                  {
                    title: "Verified",
                    text: "You can apply for shifts, and your signup RxRewards are added to your Hub Wallet.",
                    state: verified ? ("reward" as const) : ("later" as const),
                    icon: Star,
                  },
                ]
              : []),
          ]}
        />
      </Panel>
      {reviewing ? (
        <Banner tone="blue" title="Nothing to do right now">
          We&apos;ll notify you when the check is done. You can still browse shifts.
        </Banner>
      ) : null}
      <Documents progress={progress} />
    </>
  );
}

function Documents({ progress }: { progress: RegistrationProgress }) {
  const docs = documentsByType(progress.worker.credentials);
  return (
    <>
      <Heading>Documents</Heading>
      <View>
        {documentSlots(progress.worker.workerRole)
          .filter((s) => s.required || docs[s.key])
          .map((s) => {
            const doc = docs[s.key];
            return (
              <View key={s.key} style={styles.part}>
                <View style={styles.flex}>
                  <Text style={styles.title}>{s.label}</Text>
                  <Text style={styles.hint} numberOfLines={1}>
                    {doc?.fileName ?? "Not uploaded"}
                  </Text>
                </View>
                {doc ? (
                  <Badge
                    label={doc.status === "APPROVED" ? "Approved" : doc.status === "REJECTED" ? "Rejected" : "In review"}
                    tone={doc.status === "APPROVED" ? "blue" : doc.status === "REJECTED" ? "red" : "gold"}
                  />
                ) : null}
              </View>
            );
          })}
      </View>
      {progress.registrationStatus === "VERIFIED" ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => void Linking.openURL(`${WEB_URL}/worker/credentials`)}
          style={[ui.row, styles.web]}
        >
          <ExternalLink size={18} color={colors.blue} />
          <Text style={ui.link}>Add or renew a document on the website</Text>
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  gap: { gap: 14 },
  cta: { minHeight: 56 },
  title: { fontSize: 16, fontWeight: "700", color: colors.ink },
  hint: { fontSize: 13.5, lineHeight: 19, color: colors.muted },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.blue },
  part: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 64,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  dot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: colors.gray[300],
    alignItems: "center",
    justifyContent: "center",
  },
  dotDone: { backgroundColor: colors.blue, borderColor: colors.blue },
  shield: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: colors.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: { flexDirection: "row" },
  web: { minHeight: 48 },
});
