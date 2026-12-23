import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from "react-native";
import { Text } from "../../src/components/Text";
import { Stack, useRouter } from "expo-router";
import { useAuth } from "../../src/contexts/AuthContext";
import { Button, ErrorBanner, Field, Input, NoticeBanner } from "../../src/components/ui";
import { colors } from "../../src/theme/colors";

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
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Stack.Screen options={{ title: "Reset Password" }} />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Reset your password</Text>
        <Text style={styles.body}>
          Enter your account email. We&apos;ll send a link to set a new password, then you can sign in here.
        </Text>
        {error && <ErrorBanner message={error} />}
        {sent ? (
          <>
            <NoticeBanner
              message={`If an account exists for ${email.trim()}, a reset link is on its way. Check your inbox (and spam folder).`}
            />
            <Button title="Back to sign in" onPress={() => router.replace("/(auth)/login")} />
          </>
        ) : (
          <>
            <Field label="Email">
              <Input
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
                onSubmitEditing={() => void submit()}
              />
            </Field>
            <Button title="Send reset link" onPress={() => void submit()} loading={busy} />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.white },
  container: { padding: 24, gap: 14 },
  title: { fontSize: 22, fontWeight: "700", color: colors.navy },
  body: { fontSize: 15, color: colors.gray[600], lineHeight: 21 },
});
