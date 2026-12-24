import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { BackButton, BottomBar, PageTitle, useTopInset } from "./kit";
import { ui } from "./ui";

/** Frame of the signed-out screens: title on top, the main action fixed at the bottom. */
export function AuthScreen({
  title,
  sub,
  eyebrow,
  back = true,
  children,
  footer,
}: {
  title: string;
  sub?: string;
  eyebrow?: string;
  back?: boolean;
  children?: ReactNode;
  footer: ReactNode;
}) {
  const top = useTopInset();
  return (
    <KeyboardAvoidingView style={ui.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={[ui.content, { paddingTop: top }]} keyboardShouldPersistTaps="handled">
        {back ? <BackButton /> : null}
        <PageTitle eyebrow={eyebrow} title={title} sub={sub} />
        {children}
      </ScrollView>
      <BottomBar>{footer}</BottomBar>
    </KeyboardAvoidingView>
  );
}
