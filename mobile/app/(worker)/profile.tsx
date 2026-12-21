import { StyleSheet, Text, View } from "react-native";
import { useAuth } from "../../src/contexts/AuthContext";
import { Button } from "../../src/components/ui";
import { colors } from "../../src/theme/colors";

export default function WorkerProfileScreen() {
  // Auth-driven edit only: show who is signed in and offer Sign out (the
  // worker app had no way to sign out). Profile editing stays on the web in M3.
  const { me, user, signOut } = useAuth();
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Profile</Text>
      <Text style={styles.sub}>Name, photo, contact, languages, skills, software experience</Text>
      <Text style={styles.account}>{me?.profile?.fullName ?? user?.email ?? ""}</Text>
      {me?.profile?.fullName && user?.email ? <Text style={styles.sub}>{user.email}</Text> : null}
      <Button title="Sign out" variant="secondary" onPress={() => void signOut()} style={styles.signOut} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: colors.white },
  title: { fontSize: 20, fontWeight: "700", color: colors.navy, marginBottom: 8 },
  sub: { fontSize: 14, color: colors.gray[500], textAlign: "center" },
  account: { fontSize: 16, fontWeight: "600", color: colors.ink, marginTop: 24 },
  signOut: { marginTop: 24, alignSelf: "stretch" },
});
