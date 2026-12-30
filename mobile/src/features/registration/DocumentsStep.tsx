import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Check } from "lucide-react-native";
import { Text } from "../../components/Text";
import { Panel } from "../../components/kit";
import { Chip, ErrorBanner, ui } from "../../components/ui";
import { apiErrorText } from "../../lib/api";
import {
  documentsByType,
  documentSlots,
  isUsable,
  pickDocument,
  uploadDocument,
  type DocumentSlot,
  type DocumentSource,
} from "../../lib/registration";
import { colors } from "../../theme/colors";
import { StepFrame, type StepProps } from "./StepFrame";

const SOURCES: Array<{ key: DocumentSource; label: string }> = [
  { key: "camera", label: "Take photo" },
  { key: "photos", label: "Photos" },
  { key: "files", label: "Files" },
];

/** 13 */
export function DocumentsStep({ progress, next, reload }: StepProps) {
  const slots = documentSlots(progress.worker.workerRole);
  const docs = documentsByType(progress.worker.credentials);
  const [busy, setBusy] = useState<string | null>(null);
  const [replacing, setReplacing] = useState<string | null>(null);
  const [error, setError] = useState<{ key: string; text: string } | null>(null);
  const missing = slots.filter((s) => s.required && !isUsable(docs[s.key]));

  async function upload(slot: DocumentSlot, source: DocumentSource) {
    setError(null);
    setBusy(slot.key);
    try {
      const file = await pickDocument(source);
      if (!file) return;
      await uploadDocument(slot.key, file);
      await reload();
      setReplacing(null);
    } catch (err) {
      setError({ key: slot.key, text: apiErrorText(err) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <StepFrame
      title="Upload documents"
      sub="Only our verification team sees these. They are never shown to pharmacies."
      disabled={missing.length > 0 || busy !== null}
      note={missing.length > 0 ? `${missing.length} required ${missing.length === 1 ? "document" : "documents"} left` : undefined}
      onContinue={async () => next()}
    >
      {slots.map((slot) => {
        const doc = docs[slot.key];
        const done = isUsable(doc);
        return (
          <Panel key={slot.key} style={styles.slot}>
            <View style={ui.row}>
              <Text style={[styles.title, styles.flex]}>{slot.label}</Text>
              {done ? (
                <View style={styles.done}>
                  <Check size={15} color={colors.blueDark} strokeWidth={3} />
                  <Text style={styles.doneText}>Uploaded</Text>
                </View>
              ) : null}
            </View>
            {done ? <Text style={styles.hint} numberOfLines={1}>{doc!.fileName}</Text> : <Text style={styles.hint}>{slot.hint}</Text>}
            {doc?.status === "REJECTED" ? (
              <ErrorBanner message={`Not accepted: ${doc.rejectionReason ?? "please upload it again"}`} />
            ) : null}
            {error?.key === slot.key ? <ErrorBanner message={error.text} /> : null}
            {busy === slot.key ? (
              <View style={[ui.row, styles.busy]}>
                <ActivityIndicator color={colors.blue} />
                <Text style={styles.hint}>Uploading…</Text>
              </View>
            ) : done && replacing !== slot.key ? (
              <View style={ui.wrap}>
                <Chip label="Replace" a11yLabel={`Replace: ${slot.label}`} selected={false} onPress={() => setReplacing(slot.key)} disabled={busy !== null} />
              </View>
            ) : (
              <View style={ui.wrap}>
                {SOURCES.map((s) => (
                  <Chip
                    key={s.key}
                    label={s.label}
                    a11yLabel={`${s.label}: ${slot.label}`}
                    selected={false}
                    disabled={busy !== null}
                    onPress={() => void upload(slot, s.key)}
                  />
                ))}
              </View>
            )}
          </Panel>
        );
      })}
      <Text style={styles.hint}>JPG, PNG or PDF, up to 10 MB each.</Text>
    </StepFrame>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  slot: { gap: 10, alignItems: "stretch" },
  title: { fontSize: 16, fontWeight: "700", color: colors.ink },
  hint: { fontSize: 13.5, lineHeight: 19, color: colors.muted },
  done: { flexDirection: "row", alignItems: "center", gap: 5 },
  doneText: { fontSize: 13.5, fontWeight: "700", color: colors.blueDark },
  busy: { minHeight: 44 },
});
