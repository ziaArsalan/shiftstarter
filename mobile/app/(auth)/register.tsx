import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "../../src/components/Text";
import { Link, Stack, useRouter } from "expo-router";
import { resendErrorMessage, useAuth, useCooldown } from "../../src/contexts/AuthContext";
import { apiErrorText } from "../../src/lib/api";
import { ROLE_OPTIONS, type WorkerRole } from "../../src/lib/marketplace";
import { Button, Chip, ErrorBanner, Field, Input, NoticeBanner } from "../../src/components/ui";
import { WEB_URL } from "../../src/lib/config";
import { colors } from "../../src/theme/colors";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Worker-only sign-up: Supabase signUp (intent + role kept in user_metadata,
 * like the web) -> POST /auth/bootstrap { intent: "worker", workerRole }.
 * When the project requires email confirmation there is no session yet: show
 * "Confirm your email" with Resend; the link finishes setup on the web.
 * Pharmacies register on the web.
 */
export default function RegisterScreen() {
  const router = useRouter();
  const { signUp, bootstrapWorker, resendConfirmation } = useAuth();
  const [fullName, setFullName] = useState("");
  const [workerRole, setWorkerRole] = useState<WorkerRole | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmFor, setConfirmFor] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const cooldown = useCooldown();

  const errors = {
    fullName: !fullName.trim() ? "Your name is required" : undefined,
    workerRole: !workerRole ? "Please select your role" : undefined,
    email: !email.trim() ? "Email is required" : !EMAIL_RE.test(email.trim()) ? "Enter a valid email address" : undefined,
    password: password.length < 8 ? "Password must be at least 8 characters" : undefined,
  };
  const show = (k: keyof typeof errors) => (touched ? errors[k] : undefined);

  async function submit() {
    setTouched(true);
    if (Object.values(errors).some(Boolean) || !workerRole) return;
    setBusy(true);
    setError(null);
    try {
      const { needsEmailConfirmation } = await signUp(email, password, {
        intent: "worker",
        fullName: fullName.trim(),
        workerRole,
      });
      if (needsEmailConfirmation) {
        cooldown.start();
        setConfirmFor(email.trim());
        return;
      }
      try {
        await bootstrapWorker({ fullName, workerRole });
      } catch (err) {
        // Signed in but not provisioned: the gate sends them to "Finish setting up".
        setError(apiErrorText(err));
      }
      router.replace("/");
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (!confirmFor) return;
    setResending(true);
    setNotice(null);
    setError(null);
    try {
      await resendConfirmation(confirmFor);
      cooldown.start();
      setNotice("Sent. Check your inbox (and spam folder).");
    } catch (err) {
      setError(resendErrorMessage(err));
    } finally {
      setResending(false);
    }
  }

  if (confirmFor) {
    return (
      <View style={styles.confirm}>
        <Stack.Screen options={{ title: "Confirm your email" }} />
        <Text style={styles.title}>Confirm your email</Text>
        <Text style={styles.body}>
          We sent a confirmation link to <Text style={styles.bold}>{confirmFor}</Text>. Open it to activate your
          account (it opens {WEB_URL.replace(/^https?:\/\//, "")}), then sign in here.
        </Text>
        {error && <ErrorBanner message={error} />}
        {notice && <NoticeBanner message={notice} />}
        <Button
          title={cooldown.remaining > 0 ? `Resend in ${cooldown.remaining}s` : "Resend email"}
          variant="secondary"
          onPress={() => void resend()}
          loading={resending}
          disabled={cooldown.remaining > 0}
        />
        <Button title="Back to sign in" onPress={() => router.replace("/(auth)/login")} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Stack.Screen options={{ title: "Create Account" }} />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Join as a pharmacy professional</Text>
        <Text style={styles.body}>Find and book pharmacy shifts near you.</Text>
        {error && <ErrorBanner message={error} />}
        <Field label="Full name" error={show("fullName")}>
          <Input value={fullName} onChangeText={setFullName} textContentType="name" invalid={Boolean(show("fullName"))} />
        </Field>
        <Field label="Your role" error={show("workerRole")}>
          <View style={styles.chips}>
            {ROLE_OPTIONS.map((r) => (
              <Chip key={r.value} label={r.label} selected={workerRole === r.value} onPress={() => setWorkerRole(r.value)} />
            ))}
          </View>
        </Field>
        <Field label="Email" error={show("email")}>
          <Input
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            invalid={Boolean(show("email"))}
          />
        </Field>
        <Field label="Password" hint="At least 8 characters" error={show("password")}>
          <Input
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            textContentType="newPassword"
            invalid={Boolean(show("password"))}
          />
        </Field>
        <Button title="Create account" onPress={() => void submit()} loading={busy} />
        <Text style={styles.small}>
          Registering a pharmacy? Sign up on the web at {WEB_URL.replace(/^https?:\/\//, "")}.
        </Text>
        <Link href="/(auth)/login" style={styles.link}>
          Already have an account? Sign in
        </Link>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.white },
  container: { padding: 24, gap: 14, paddingBottom: 40 },
  confirm: { flex: 1, padding: 24, gap: 14, justifyContent: "center", backgroundColor: colors.white },
  title: { fontSize: 22, fontWeight: "700", color: colors.navy },
  body: { fontSize: 15, color: colors.gray[600], lineHeight: 21 },
  bold: { fontWeight: "700", color: colors.ink },
  small: { fontSize: 13, color: colors.gray[500], textAlign: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  link: { color: colors.blue, textAlign: "center", fontSize: 14 },
});
