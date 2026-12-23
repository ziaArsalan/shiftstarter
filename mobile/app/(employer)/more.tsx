import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "../../src/components/Text";
import { useAuth } from "../../src/contexts/AuthContext";
import { colors } from "../../src/theme/colors";

export default function EmployerMoreScreen() {
  const { user, signOut } = useAuth();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>More</Text>
      <Text style={styles.email}>{user?.email}</Text>

      <Pressable style={styles.signOut} onPress={signOut}>
        <Text style={styles.signOutText}>Sign Out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: colors.white },
  title: { fontSize: 20, fontWeight: "700", color: colors.navy, marginBottom: 8 },
  email: { fontSize: 14, color: colors.gray[500], marginBottom: 32 },
  signOut: {
    backgroundColor: colors.error,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 32,
  },
  signOutText: { color: colors.white, fontSize: 16, fontWeight: "600" },
});
