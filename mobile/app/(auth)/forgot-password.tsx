import { useState } from "react";
import { StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "../../src/contexts/AuthContext";
import { AuthScreen } from "../../src/components/AuthScreen";
import { Button, ErrorBanner, Field, Input, NoticeBanner } from "../../src/components/ui";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Supabase resetPasswordForEmail. The link opens the web app's
 * /reset-password page (a mobile deep link is not in M3); the new password
 * then works here too.
 */
export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit() {
    if (!EMAIL_RE.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await resetPassword(email);
      setSent(true);
    } catch (err) {
      const { status } = (err ?? {}) as { status?: unknown };
      setError(
        status === 429
          ? "Too many emails sent. Please wait a minute and try again."
          : "We couldn't send the reset email. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen
      title="Reset your password"
      sub="Enter your account email. We'll send a link to set a new password, then you can log in here."
      footer={
        <>
          {error && <ErrorBanner message={error} />}
          {sent ? (
            <Button title="Back to log in" onPress={() => router.replace("/(auth)/login")} style={styles.cta} />
          ) : (
            <Button title="Send reset link" onPress={() => void submit()} loading={busy} style={styles.cta} />
          )}
        </>
      }
    >
      {sent ? (
        <NoticeBanner
          message={`If an account exists for ${email.trim()}, a reset link is on its way. Check your inbox (and spam folder).`}
        />
      ) : (
        <Field label="Email">
          <Input
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            accessibilityLabel="Email"
            onSubmitEditing={() => void submit()}
          />
        </Field>
      )}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({ cta: { minHeight: 56 } });
