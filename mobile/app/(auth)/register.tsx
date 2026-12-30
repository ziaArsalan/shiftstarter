import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../../src/components/Text";
import { Link, useRouter } from "expo-router";
import { resendErrorMessage, useAuth, useCooldown } from "../../src/contexts/AuthContext";
import { apiErrorText } from "../../src/lib/api";
import { ROLE_OPTIONS, type WorkerRole } from "../../src/lib/marketplace";
import { AuthScreen } from "../../src/components/AuthScreen";
import { Button, Chip, ErrorBanner, Field, Input, NoticeBanner, ui } from "../../src/components/ui";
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
      <AuthScreen
        back={false}
        title="Confirm your email"
        sub={`We sent a confirmation link to ${confirmFor}. Open it to activate your account (it opens ${WEB_URL.replace(/^https?:\/\//, "")}), then log in here.`}
        footer={
          <>
            <Button title="Back to log in" onPress={() => router.replace("/(auth)/login")} style={styles.cta} />
            <Button
              title={cooldown.remaining > 0 ? `Resend in ${cooldown.remaining}s` : "Resend email"}
              variant="ghost"
              onPress={() => void resend()}
              loading={resending}
              disabled={cooldown.remaining > 0}
            />
          </>
        }
      >
        {error && <ErrorBanner message={error} />}
        {notice && <NoticeBanner message={notice} />}
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title="Create your account"
      sub="Create your login, then we walk you through your registration step by step. Your $5 signup RxRewards land in your Hub Wallet once your registration is verified."
      footer={
        <>
          {error && <ErrorBanner message={error} />}
          <Button title="Create account" onPress={() => void submit()} loading={busy} style={styles.cta} />
          <Link href="/(auth)/login" style={styles.link} maxFontSizeMultiplier={1.6}>
            Already registered? <Text style={ui.link}>Log in</Text>
          </Link>
        </>
      }
    >
        <Field label="Full name" error={show("fullName")}>
          <Input value={fullName} onChangeText={setFullName} textContentType="name" invalid={Boolean(show("fullName"))} />
        </Field>
        <Field label="I am a…" error={show("workerRole")}>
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
        <Text style={ui.small}>
          Registering a pharmacy? Sign up on the web at {WEB_URL.replace(/^https?:\/\//, "")}.
        </Text>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  cta: { minHeight: 56 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  link: { color: colors.muted, textAlign: "center", fontSize: 14.5, paddingVertical: 10 },
});
