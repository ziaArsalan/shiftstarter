import { useCallback, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { useWorkerData } from "../contexts/WorkerDataContext";
import { colors } from "../theme/colors";
import { BackButton, OfflineBanner, useTopInset } from "./kit";
import { ui } from "./ui";

/** Frame of a worker screen: refreshes on focus and on pull, says when offline, keeps the main action at the bottom. */
export function WorkerScreen({
  children,
  onRefresh,
  back = true,
  bottom,
}: {
  children: ReactNode;
  /** The screen's own data. Keep it stable (useCallback): it also runs on focus. */
  onRefresh?: () => Promise<unknown>;
  back?: boolean;
  bottom?: ReactNode;
}) {
  const top = useTopInset();
  const { offline, refresh } = useWorkerData();
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(() => Promise.all([refresh(), onRefresh?.()]), [refresh, onRefresh]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <KeyboardAvoidingView style={ui.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        contentContainerStyle={[ui.content, { paddingTop: top }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={colors.ink}
          />
        }
      >
        {back ? (
          <View>
            <BackButton />
          </View>
        ) : null}
        {offline ? <OfflineBanner /> : null}
        {children}
      </ScrollView>
      {bottom}
    </KeyboardAvoidingView>
  );
}
