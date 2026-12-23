import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { Inter_800ExtraBold } from "@expo-google-fonts/inter/800ExtraBold";
import { AuthProvider, useAuth } from "../src/contexts/AuthContext";

/**
 * Root navigator. `app/index.tsx` is the gate that decides where a user goes;
 * the Protected groups make sure nothing else (a deep link, a stale history
 * entry) can reach a group the user is not allowed into:
 * - (worker) only for a signed-in, provisioned worker.
 * - (employer) for nobody in M3 — it stays an unbuilt placeholder, and
 *   pharmacy accounts are sent to the web app instead (app/web-only.tsx).
 */
function RootNavigator() {
  const { session, kind } = useAuth();
  const isWorker = Boolean(session) && kind === "worker";

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="complete-signup" />
      <Stack.Screen name="web-only" />
      <Stack.Protected guard={isWorker}>
        <Stack.Screen name="(worker)" />
      </Stack.Protected>
      <Stack.Protected guard={false}>
        <Stack.Screen name="(employer)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });
  // A font that fails to load must not lock people out: carry on with the system font.
  if (!fontsLoaded && !fontError) return null;

  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <RootNavigator />
    </AuthProvider>
  );
}
