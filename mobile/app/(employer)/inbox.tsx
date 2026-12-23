import { StyleSheet, View } from "react-native";
import { Text } from "../../src/components/Text";
import { colors } from "../../src/theme/colors";

export default function EmployerInboxScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Inbox</Text>
      <Text style={styles.sub}>Messages and notifications from applicants</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: colors.white },
  title: { fontSize: 20, fontWeight: "700", color: colors.navy, marginBottom: 8 },
  sub: { fontSize: 14, color: colors.gray[500], textAlign: "center" },
});
