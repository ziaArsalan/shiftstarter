import { Redirect, Stack } from "expo-router";
import { StatusBarStrip } from "../../src/components/kit";
import { useAuth } from "../../src/contexts/AuthContext";
import { WorkerDataProvider } from "../../src/contexts/WorkerDataContext";
import { colors } from "../../src/theme/colors";

export const unstable_settings = { anchor: "(tabs)" };

/** Tabs, with shift detail, apply, application status, alerts and credentials opening above them. */
export default function WorkerLayout() {
  const { session, kind, loading } = useAuth();
  // Belt and braces with the root Stack.Protected guard: only a provisioned
  // worker gets these screens; anyone else goes back through the gate.
  if (!loading && (!session || kind !== "worker")) return <Redirect href="/" />;

  return (
    <WorkerDataProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.white } }} />
      <StatusBarStrip />
    </WorkerDataProvider>
  );
}
