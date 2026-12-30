import { useState } from "react";
import { StyleSheet } from "react-native";
import { Text } from "../../src/components/Text";
import { Link, useRouter } from "expo-router";
import {
  isEmailNotConfirmedError,
  resendErrorMessage,
  useAuth,
  useCooldown,
} from "../../src/contexts/AuthContext";
import { AuthScreen } from "../../src/components/AuthScreen";
import { Banner } from "../../src/components/kit";
import { Button, ErrorBanner, Field, Input, NoticeBanner, ui } from "../../src/components/ui";
import { colors } from "../../src/theme/colors";

export default function LoginScreen() {
  const router = useRouter();
  const { signIn, resendConfirmation } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const cooldown = useCooldown();

  async function handleLogin() {
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setLoading(true);
    setError(null);
    setNotice(null);
    setUnconfirmed(false);
    try {
      await signIn(email, password);
      router.replace("/");
    } catch (err) {
      if (isEmailNotConfirmedError(err)) {
        setUnconfirmed(true);
      } else {
        setError(err instanceof Error ? err.message : "Sign in failed. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function resend() {
    setResending(true);
    setNotice(null);
    setError(null);
    try {
      await resendConfirmation(email);
      cooldown.start();
      setNotice(`We sent a new confirmation link to ${email.trim()}.`);
    } catch (err) {
      setError(resendErrorMessage(err));
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthScreen
      title="Log in"
      sub="Welcome back. Your shifts, schedule and RxRewards are waiting."
      footer={
        <>
          {error && <ErrorBanner message={error} />}
          <Button title="Log in" onPress={() => void handleLogin()} loading={loading} style={styles.cta} />
          <Link href="/(auth)/register" style={styles.link} maxFontSizeMultiplier={1.6}>
            New here? <Text style={ui.link}>Create an account</Text>
          </Link>
        </>
      }
    >
      {unconfirmed && (
        <>
          <Banner tone="gold" title="Please confirm your email first">
            We sent a confirmation link to {email.trim()}. Open it, then come back and log in.
          </Banner>
          <Button
            title={cooldown.remaining > 0 ? `Resend in ${cooldown.remaining}s` : "Resend confirmation email"}
            variant="secondary"
            onPress={() => void resend()}
            loading={resending}
            disabled={cooldown.remaining > 0}
          />
        </>
      )}
      {notice && <NoticeBanner message={notice} />}
      <Field label="Email">
        <Input
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="emailAddress"
          accessibilityLabel="Email"
        />
      </Field>
      <Field label="Password">
        <Input
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          textContentType="password"
          accessibilityLabel="Password"
          onSubmitEditing={() => void handleLogin()}
        />
      </Field>
      <Link href="/(auth)/forgot-password" style={styles.forgot}>
        <Text style={ui.link}>Forgot password?</Text>
      </Link>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  cta: { minHeight: 56 },
  link: { color: colors.muted, textAlign: "center", fontSize: 14.5, paddingVertical: 10 },
  forgot: { paddingVertical: 12 },
});
