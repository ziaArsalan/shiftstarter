import { StyleSheet, View } from "react-native";
import { Text } from "../../src/components/Text";
import { colors } from "../../src/theme/colors";

export default function EmployerShiftsScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Shifts Calendar</Text>
      <Text style={styles.sub}>Week view with shift cards, status badges, and worker assignments</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: colors.white },
  title: { fontSize: 20, fontWeight: "700", color: colors.navy, marginBottom: 8 },
  sub: { fontSize: 14, color: colors.gray[500], textAlign: "center" },
});
