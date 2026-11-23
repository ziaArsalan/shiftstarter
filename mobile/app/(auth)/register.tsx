import { StyleSheet, Text, View } from "react-native";
import { Stack } from "expo-router";
import { colors } from "../../src/theme/colors";

export default function RegisterScreen() {
  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: "Create Account" }} />
      <Text style={styles.title}>Create Account</Text>
      <Text style={styles.placeholder}>Registration form — coming in M3</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: colors.white },
  title: { fontSize: 24, fontWeight: "700", color: colors.navy, marginBottom: 8 },
  placeholder: { fontSize: 14, color: colors.gray[500] },
});
