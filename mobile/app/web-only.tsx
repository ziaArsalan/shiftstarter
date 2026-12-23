import { Redirect } from "expo-router";
import { Linking, StyleSheet, View } from "react-native";
import { Text } from "../src/components/Text";
import { useAuth } from "../src/contexts/AuthContext";
import { Button } from "../src/components/ui";
import { WEB_URL } from "../src/lib/config";
import { colors } from "../src/theme/colors";

/**
 * Pharmacy owners, managers and super admins: the mobile app is worker-only
 * in M3, so these accounts are pointed at the web app. They never reach the
 * (employer) placeholder group.
 */
export default function WebOnlyScreen() {
  const { session, user, me, signOut } = useAuth();
  if (!session) return <Redirect href="/(auth)/login" />;

  const host = WEB_URL.replace(/^https?:\/\//, "");
  const isAdmin = me?.capabilities.isSuperAdmin ?? false;

  return (
    <View style={styles.container}>
      <Text style={styles.logo}>ShiftStarter</Text>
      <Text style={styles.title}>{isAdmin ? "Admin accounts use the web app" : "Pharmacy accounts use the web app"}</Text>
      <Text style={styles.body}>
        The ShiftStarter mobile app is for pharmacy professionals finding shifts. To manage your pharmacy, post
        shifts and review applicants, sign in at {host}.
      </Text>
      {user?.email ? <Text style={styles.email}>Signed in as {user.email}</Text> : null}
      <View style={styles.actions}>
        <Button title={`Open ${host}`} onPress={() => void Linking.openURL(WEB_URL)} />
        <Button title="Sign out" variant="secondary" onPress={() => void signOut()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", padding: 24, gap: 14, backgroundColor: colors.white },
  logo: { fontSize: 28, fontWeight: "700", color: colors.navy, textAlign: "center", marginBottom: 12 },
  title: { fontSize: 20, fontWeight: "700", color: colors.navy, textAlign: "center" },
  body: { fontSize: 15, color: colors.gray[600], textAlign: "center", lineHeight: 22 },
  email: { fontSize: 13, color: colors.gray[500], textAlign: "center" },
  actions: { gap: 10, marginTop: 12 },
});
