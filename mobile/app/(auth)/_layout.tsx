import { Stack } from "expo-router";
import { colors } from "../../src/theme/colors";

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.white },
        headerTintColor: colors.ink,
        headerShadowVisible: false,
        headerBackButtonDisplayMode: "minimal",
        headerTitleStyle: { fontWeight: "600" },
        contentStyle: { backgroundColor: colors.white },
      }}
    />
  );
}
