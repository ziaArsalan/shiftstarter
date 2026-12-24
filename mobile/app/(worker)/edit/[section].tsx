import { useCallback, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { BackButton, useTopInset } from "../../../src/components/kit";
import { Button, ErrorBanner, Loading, ui } from "../../../src/components/ui";
import { useAuth } from "../../../src/contexts/AuthContext";
import { EDITABLE, STEPS } from "../../../src/features/registration/steps";
import { StepFrameContext } from "../../../src/features/registration/StepFrame";
import { api, apiErrorText } from "../../../src/lib/api";
import { getProgress, type RegistrationProgress } from "../../../src/lib/registration";

/** One part of the profile, on the same form the sign-up uses. */
export default function EditProfileScreen() {
  const router = useRouter();
  const top = useTopInset();
  const { section } = useLocalSearchParams<{ section: string }>();
  const { refreshMe } = useAuth();
  const [progress, setProgress] = useState<RegistrationProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const step = EDITABLE[section ?? ""];

  const load = useCallback(async () => {
    setError(null);
    try {
      setProgress(await getProgress());
    } catch (err) {
      setError(apiErrorText(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const close = useCallback(() => (router.canGoBack() ? router.back() : router.replace("/")), [router]);
  const frame = useMemo(() => ({ eyebrow: "Your profile", onBack: close, editing: true }), [close]);

  if (!step) return <Redirect href="/(worker)/(tabs)/profile" />;
  if (!progress) {
    return error ? (
      <View style={[ui.screen, ui.content, { paddingTop: top }]}>
        <BackButton />
        <ErrorBanner message={error} />
        <Button title="Try again" onPress={() => void load()} />
      </View>
    ) : (
      <Loading />
    );
  }

  const { Step } = STEPS[step - 1]!;
  return (
    <StepFrameContext.Provider value={frame}>
      <Step
        progress={progress}
        reload={load}
        next={close}
        save={async (data) => {
          await api("/workers/me/profile", { method: "PUT", body: data });
          void refreshMe();
        }}
      />
    </StepFrameContext.Provider>
  );
}
