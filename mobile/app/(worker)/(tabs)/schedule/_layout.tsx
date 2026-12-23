import { Stack } from "expo-router";
import { colors } from "../../../../src/theme/colors";

// SDK 58: the anchor is the stack's back destination for a deep link into a later screen.
export const unstable_settings = { anchor: "index" };

export default function TabStack() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.white } }} />;
}
