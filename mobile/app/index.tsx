import { useState } from "react";
import { Redirect } from "expo-router";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Text } from "../src/components/Text";
import { useAuth } from "../src/contexts/AuthContext";
import { Button } from "../src/components/ui";
import { colors } from "../src/theme/colors";

/**
 * The gate. Decides from GET /auth/me capabilities (never a guessed role):
 * - no session            -> welcome
 * - /auth/me failed       -> retry / sign out (don't guess a destination)
 * - org owner/manager/admin -> "use the web app" (never (employer))
 * - worker                -> (worker) tabs
 * - not provisioned yet   -> finish worker sign-up (a pharmacy sign-up that was
 *                            never finished is sent to the web app instead)
 */
export default function Index() {
  const { session, user, me, meError, kind, loading, refreshMe, signOut } = useAuth();
  const [retrying, setRetrying] = useState(false);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.blue} />
      </View>
    );
  }

  if (!session) return <Redirect href="/(auth)/welcome" />;

  if (!me) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>We couldn&apos;t load your account</Text>
        <Text style={styles.body}>
          {meError
            ? "ShiftStarter didn't respond. Check your connection and try again."
            : "Something went wrong while signing you in."}
        </Text>
        <View style={styles.actions}>
          <Button
            title="Try again"
            loading={retrying}
            onPress={async () => {
              setRetrying(true);
              await refreshMe();
              setRetrying(false);
            }}
          />
          <Button title="Sign out" variant="secondary" onPress={() => void signOut()} />
        </View>
      </View>
    );
  }

  if (kind === "org") return <Redirect href="/web-only" />;
  if (kind === "worker") {
    // A brand-new account goes straight into sign-up; "Finish later" there opens the shifts.
    const isNew = me.worker?.registrationStatus === "STARTED";
    return <Redirect href={isNew ? "/(worker)/registration" : "/(worker)/(tabs)/shifts"} />;
  }

  // Unprovisioned: a pharmacy sign-up started on the web must be finished there.
  if (user?.user_metadata?.intent === "pharmacy") return <Redirect href="/web-only" />;
  return <Redirect href="/complete-signup" />;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 12,
    backgroundColor: colors.white,
  },
  title: { fontSize: 20, fontWeight: "700", color: colors.navy, textAlign: "center" },
  body: { fontSize: 15, color: colors.gray[600], textAlign: "center" },
  actions: { gap: 10, alignSelf: "stretch", marginTop: 8 },
});
