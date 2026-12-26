import { useCallback, useEffect, useMemo, useState } from "react";
import { BackHandler, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Button, ErrorBanner, Loading, ui } from "../../src/components/ui";
import { useAuth } from "../../src/contexts/AuthContext";
import { GoToStepContext } from "../../src/features/registration/goToStep";
import { STEPS } from "../../src/features/registration/steps";
import { StepFrameContext } from "../../src/features/registration/StepFrame";
import { api, apiErrorText } from "../../src/lib/api";
import { canEditRegistration, getProgress, type RegistrationProgress } from "../../src/lib/registration";

/**
 * The 14-step sign-up (same steps, order and API as the web wizard). Each step
 * saves before moving on, and opening this screen resumes at the saved step,
 * including one reached on the web.
 */
export default function RegistrationScreen() {
  const router = useRouter();
  const { step: asked } = useLocalSearchParams<{ step?: string }>();
  const { refreshMe } = useAuth();
  const [progress, setProgress] = useState<RegistrationProgress | null>(null);
  const [step, setStep] = useState(1);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setProgress(await getProgress());
  }, []);

  const open = useCallback(async () => {
    setError(null);
    try {
      const p = await getProgress();
      if (!canEditRegistration(p.registrationStatus)) {
        router.replace("/(worker)/credentials");
        return;
      }
      // At the review with something undone (a rejected document), open that instead.
      const undone = STEPS.findIndex((_, i) => !p.completedSteps.includes(i + 1)) + 1;
      const resume = p.currentStep >= STEPS.length && undone > 0 ? undone : p.currentStep;
      setStep(Math.min(STEPS.length, Math.max(1, Number(asked) || resume)));
      setProgress(p);
    } catch (err) {
      setError(apiErrorText(err));
    }
  }, [asked, router]);

  useEffect(() => {
    void open();
  }, [open]);

  const exit = useCallback(() => {
    void refreshMe();
    if (router.canGoBack()) router.back();
    else router.replace("/(worker)/(tabs)/shifts");
  }, [refreshMe, router]);

  const back = useCallback(() => {
    if (reviewing) {
      setReviewing(false);
      setStep(STEPS.length);
    } else if (step > 1) setStep(step - 1);
    else exit();
  }, [reviewing, step, exit]);

  // Android's back button moves one step back instead of leaving the sign-up.
  // Only while this screen is on top: a second copy underneath would swallow the press.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        back();
        return true;
      });
      return () => sub.remove();
    }, [back]),
  );

  const goTo = useCallback((s: number) => {
    setReviewing(true);
    setStep(s);
  }, []);

  const current = STEPS[step - 1]!;
  const frame = useMemo(
    () => ({
      eyebrow: `Step ${step} of ${STEPS.length} · ${current.name}`,
      percent: progress?.percentComplete ?? 0,
      onBack: back,
      onExit: exit,
      editing: false,
    }),
    [step, current.name, progress?.percentComplete, back, exit],
  );

  if (!progress) {
    return error ? (
      <View style={[ui.screen, ui.content, { justifyContent: "center" }]}>
        <ErrorBanner message={error} />
        <Button title="Try again" onPress={() => void open()} />
        <Button title="Not now" variant="ghost" onPress={exit} />
      </View>
    ) : (
      <Loading />
    );
  }

  async function next() {
    if (step === STEPS.length) {
      await refreshMe();
      router.dismissTo("/(worker)/credentials");
      return;
    }
    // A changed role asks other questions and documents, so go through those again.
    if (reviewing && step !== 3) {
      setReviewing(false);
      setStep(STEPS.length);
      return;
    }
    setReviewing(false);
    setStep(step + 1);
  }

  return (
    <StepFrameContext.Provider value={frame}>
      <GoToStepContext.Provider value={goTo}>
        <current.Step
          key={step}
          progress={progress}
          reload={reload}
          next={() => void next()}
          save={async (data) => {
            await api(`/registration/step/${step}`, { method: "PATCH", body: data });
            await reload();
          }}
        />
      </GoToStepContext.Provider>
    </StepFrameContext.Provider>
  );
}
