import { Stack } from "expo-router";
import { colors } from "../../../src/theme/colors";

// SDK 58: `initialRouteName` is gone; the anchor is the stack's back destination
// for a deep link straight into a shift detail.
export const unstable_settings = { anchor: "index" };

/** Find Shifts tab: search list -> shift detail (+ apply). */
export default function ShiftsStackLayout() {
  return (
    <Stack
      screenOptions={{
        // Opaque branded header (iOS 26 makes Stack headers transparent by default).
        headerTransparent: false,
        headerStyle: { backgroundColor: colors.navy },
        headerTintColor: colors.white,
        headerTitleStyle: { fontWeight: "600" },
        contentStyle: { backgroundColor: colors.gray[50] },
      }}
    >
      <Stack.Screen name="index" options={{ title: "Find Shifts" }} />
      <Stack.Screen name="[id]" options={{ title: "Shift" }} />
    </Stack>
  );
}
