import { StyleSheet, Text, View } from "react-native";
import { colors } from "../../src/theme/colors";

export default function WorkerCredentialsScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Credentials</Text>
      <Text style={styles.sub}>Licenses, certifications, and document uploads</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: colors.white },
  title: { fontSize: 20, fontWeight: "700", color: colors.navy, marginBottom: 8 },
  sub: { fontSize: 14, color: colors.gray[500], textAlign: "center" },
});
