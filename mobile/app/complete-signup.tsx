import { useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "../src/components/Text";
import { useAuth } from "../src/contexts/AuthContext";
import { apiErrorText } from "../src/lib/api";
import { ROLE_OPTIONS, type WorkerRole } from "../src/lib/marketplace";
import { Button, Chip, ErrorBanner, Field, Input } from "../src/components/ui";
import { colors } from "../src/theme/colors";

function isWorkerRole(v: unknown): v is WorkerRole {
  return typeof v === "string" && ROLE_OPTIONS.some((r) => r.value === v);
}

/**
 * Signed in, but no worker profile yet (the pre-provisioned state: no Profile
 * row, or a Profile without a WorkerProfile). Finishes worker sign-up with
 * POST /auth/bootstrap (intent "worker"), prefilled from the sign-up choices
 * kept in user_metadata.
 */
export default function CompleteSignupScreen() {
  const router = useRouter();
  const { session, user, kind, bootstrapWorker, signOut } = useAuth();
  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const [fullName, setFullName] = useState(typeof meta.fullName === "string" ? meta.fullName : "");
  const [workerRole, setWorkerRole] = useState<WorkerRole | null>(isWorkerRole(meta.workerRole) ? meta.workerRole : null);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  if (!session) return <Redirect href="/(auth)/login" />;
  if (kind === "worker" || kind === "org") return <Redirect href="/" />;

  const nameError = touched && !fullName.trim() ? "Your name is required" : undefined;
  const roleError = touched && !workerRole ? "Please select your role" : undefined;

  async function submit() {
    setTouched(true);
    if (!fullName.trim() || !workerRole) return;
    setBusy(true);
    setError(null);
    try {
      await bootstrapWorker({ fullName, workerRole, phone });
      router.replace("/");
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Finish setting up</Text>
        <Text style={styles.body}>
          Tell us who you are so we can show you shifts for your role.
          {user?.email ? ` Signed in as ${user.email}.` : ""}
        </Text>
        {error && <ErrorBanner message={error} />}
        <Field label="Full name" error={nameError}>
          <Input value={fullName} onChangeText={setFullName} textContentType="name" invalid={Boolean(nameError)} />
        </Field>
        <Field label="Your role" error={roleError}>
          <View style={styles.chips}>
            {ROLE_OPTIONS.map((r) => (
              <Chip key={r.value} label={r.label} selected={workerRole === r.value} onPress={() => setWorkerRole(r.value)} />
            ))}
          </View>
        </Field>
        <Field label="Phone (optional)">
          <Input value={phone} onChangeText={setPhone} keyboardType="phone-pad" textContentType="telephoneNumber" />
        </Field>
        <Button title="Continue" onPress={() => void submit()} loading={busy} />
        <Button title="Sign out" variant="ghost" onPress={() => void signOut()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.white },
  container: { padding: 24, paddingTop: 72, gap: 16 },
  title: { fontSize: 24, fontWeight: "700", color: colors.navy },
  body: { fontSize: 15, color: colors.gray[600] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
