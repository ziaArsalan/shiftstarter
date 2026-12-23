import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "../../src/components/Text";
import { Link, Stack, useRouter } from "expo-router";
import {
  isEmailNotConfirmedError,
  resendErrorMessage,
  useAuth,
  useCooldown,
} from "../../src/contexts/AuthContext";
import { Button, ErrorBanner, Input, NoticeBanner } from "../../src/components/ui";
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
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Stack.Screen options={{ title: "Log in" }} />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.logo}>ShiftStarter</Text>
          <Text style={styles.subtitle}>Pharmacy Staffing Marketplace</Text>
        </View>

        <View style={styles.form}>
          {error && <ErrorBanner message={error} />}
          {unconfirmed && (
            <View style={styles.unconfirmed}>
              <Text style={styles.unconfirmedTitle}>Please confirm your email first</Text>
              <Text style={styles.unconfirmedBody}>
                We sent a confirmation link to {email.trim()}. Open it, then come back and sign in.
              </Text>
              <Button
                title={cooldown.remaining > 0 ? `Resend in ${cooldown.remaining}s` : "Resend confirmation email"}
                variant="secondary"
                onPress={() => void resend()}
                loading={resending}
                disabled={cooldown.remaining > 0}
              />
            </View>
          )}
          {notice && <NoticeBanner message={notice} />}
          <Input
            placeholder="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            accessibilityLabel="Email"
          />
          <Input
            placeholder="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            textContentType="password"
            accessibilityLabel="Password"
            onSubmitEditing={() => void handleLogin()}
          />

          <Button title="Sign In" onPress={() => void handleLogin()} loading={loading} style={styles.submit} />

          <Link href="/(auth)/forgot-password" style={styles.link}>
            Forgot password?
          </Link>
          <Link href="/(auth)/register" style={styles.link}>
            New here? Create a worker account
          </Link>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.white },
  container: { paddingHorizontal: 24, paddingBottom: 32 },
  header: { marginTop: 32, alignItems: "center", marginBottom: 40 },
  logo: { fontSize: 32, fontWeight: "700", color: colors.navy },
  subtitle: { fontSize: 14, color: colors.gray[500], marginTop: 4 },
  form: { gap: 14 },
  submit: { marginTop: 6 },
  link: { color: colors.blue, textAlign: "center", fontSize: 14, marginTop: 4 },
  unconfirmed: {
    gap: 8,
    backgroundColor: "#FFFBEB",
    borderColor: "#FDE68A",
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
  },
  unconfirmedTitle: { fontSize: 15, fontWeight: "700", color: colors.ink },
  unconfirmedBody: { fontSize: 14, color: colors.gray[700] },
});
