import { StyleSheet, Text, View } from "react-native";
import { colors } from "../../src/theme/colors";

export default function WorkerProfileScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Profile</Text>
      <Text style={styles.sub}>Name, photo, contact, languages, skills, software experience</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: colors.white },
  title: { fontSize: 20, fontWeight: "700", color: colors.navy, marginBottom: 8 },
  sub: { fontSize: 14, color: colors.gray[500], textAlign: "center" },
});
