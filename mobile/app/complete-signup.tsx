import { useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useAuth } from "../src/contexts/AuthContext";
import { apiErrorText } from "../src/lib/api";
import { ROLE_OPTIONS, type WorkerRole } from "../src/lib/marketplace";
import { AuthScreen } from "../src/components/AuthScreen";
import { Button, Chip, ErrorBanner, Field, Input } from "../src/components/ui";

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
      await bootstrapWorker({ fullName, workerRole });
      router.replace("/");
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen
      back={false}
      title="Finish setting up"
      sub={`Tell us who you are so we can show you shifts for your role.${user?.email ? ` Signed in as ${user.email}.` : ""}`}
      footer={
        <>
          {error && <ErrorBanner message={error} />}
          <Button title="Continue" onPress={() => void submit()} loading={busy} style={styles.cta} />
          <Button title="Sign out" variant="ghost" onPress={() => void signOut()} />
        </>
      }
    >
      <Field label="Full name" error={nameError}>
        <Input value={fullName} onChangeText={setFullName} textContentType="name" invalid={Boolean(nameError)} />
      </Field>
      <Field label="I am a…" error={roleError}>
        <View style={styles.chips}>
          {ROLE_OPTIONS.map((r) => (
            <Chip key={r.value} label={r.label} selected={workerRole === r.value} onPress={() => setWorkerRole(r.value)} />
          ))}
        </View>
      </Field>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  cta: { minHeight: 56 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
