import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "../../components/Text";
import { BackButton, BottomBar, PageTitle, useTopInset } from "../../components/kit";
import { Button, ErrorBanner, Input, ui } from "../../components/ui";
import { ApiError, apiErrorText } from "../../lib/api";
import type { RegistrationProgress } from "../../lib/registration";
import { colors } from "../../theme/colors";

/** What every step gets: saved answers, how to save, and where to go next. */
export interface StepProps {
  progress: RegistrationProgress;
  save: (data: Record<string, unknown>) => Promise<void>;
  next: () => void;
  /** Re-reads the saved answers after something changed outside `save`. */
  reload: () => Promise<void>;
}

interface FrameContext {
  eyebrow: string;
  /** Hidden when editing a finished profile. */
  percent?: number;
  onBack: () => void;
  onExit?: () => void;
  editing: boolean;
}

export const StepFrameContext = createContext<FrameContext | null>(null);

/** The server lists every missing item in `details` as plain sentences. */
function messageOf(err: unknown): string {
  if (err instanceof ApiError && err.items.length > 0) return [err.message, ...err.items].join("\n• ");
  return apiErrorText(err);
}

export function StepFrame({
  title,
  sub,
  children,
  onContinue,
  label,
  disabled,
  note,
  onSkip,
}: {
  title: string;
  sub?: string;
  children: ReactNode;
  onContinue: () => Promise<void>;
  label?: string;
  disabled?: boolean;
  note?: string;
  onSkip?: () => Promise<void>;
}) {
  const frame = useContext(StepFrameContext);
  if (!frame) throw new Error("StepFrame needs StepFrameContext");
  const top = useTopInset();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={ui.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={[ui.content, { paddingTop: top }]} keyboardShouldPersistTaps="handled">
        <View style={styles.top}>
          <BackButton onPress={frame.onBack} />
          {frame.onExit ? (
            <Pressable accessibilityRole="button" onPress={frame.onExit} hitSlop={12} style={styles.exit}>
              <Text style={ui.link}>Finish later</Text>
            </Pressable>
          ) : null}
        </View>
        {frame.percent !== undefined ? (
          <View
            style={styles.track}
            accessibilityRole="progressbar"
            accessibilityLabel={`${frame.percent}% complete`}
            accessibilityValue={{ min: 0, max: 100, now: frame.percent }}
          >
            <View style={[styles.fill, { width: `${frame.percent}%` }]} />
          </View>
        ) : null}
        <PageTitle eyebrow={frame.eyebrow} title={title} sub={sub} />
        {children}
      </ScrollView>
      <BottomBar note={note}>
        {error ? <ErrorBanner message={error} /> : null}
        <Button
          title={label ?? (frame.editing ? "Save" : "Continue")}
          onPress={() => void run(onContinue)}
          loading={busy}
          disabled={disabled}
          style={styles.cta}
        />
        {onSkip && !frame.editing ? (
          <Button title="Skip for now" variant="ghost" onPress={() => void run(onSkip)} disabled={busy} />
        ) : null}
      </BottomBar>
    </KeyboardAvoidingView>
  );
}

export function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>{title}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {children}
    </View>
  );
}

interface Option {
  id: string;
  label: string;
  group?: string;
}

/** Tap-first choices. One answer replaces the last; `multi` adds and removes. */
export function Options({
  options,
  value,
  onChange,
  multi,
  search,
}: {
  options: Option[];
  value: string[];
  onChange: (ids: string[]) => void;
  multi?: boolean;
  /** Placeholder of the search box; no box without it. */
  search?: string;
}) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const found = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
    const map = new Map<string, Option[]>();
    for (const o of found) map.set(o.group ?? "", [...(map.get(o.group ?? "") ?? []), o]);
    return [...map];
  }, [options, query]);

  function toggle(id: string) {
    if (!multi) onChange([id]);
    else onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  }

  return (
    <View style={styles.options}>
      {search ? (
        <Input value={query} onChangeText={setQuery} placeholder={search} accessibilityLabel={search} autoCorrect={false} />
      ) : null}
      {groups.length === 0 ? <Text style={styles.hint}>Nothing matches &ldquo;{query.trim()}&rdquo;.</Text> : null}
      {groups.map(([group, items]) => (
        <View key={group} style={styles.options}>
          {group ? <Text style={styles.groupTitle}>{group}</Text> : null}
          <View style={ui.wrap}>
            {items.map((o) => {
              const on = value.includes(o.id);
              return (
                <Pressable
                  key={o.id}
                  accessibilityRole={multi ? "checkbox" : "radio"}
                  accessibilityState={{ checked: on }}
                  onPress={() => toggle(o.id)}
                  style={[styles.option, on && styles.optionOn]}
                >
                  <Text style={[styles.optionText, on && styles.optionTextOn]}>{o.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      {multi && search && value.length > 0 ? <Text style={styles.hint}>{value.length} selected</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  exit: { minHeight: 44, justifyContent: "center" },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.blue },
  cta: { minHeight: 56 },
  group: { gap: 10, marginTop: 4 },
  groupTitle: { fontSize: 16, fontWeight: "700", color: colors.ink },
  hint: { fontSize: 13.5, lineHeight: 19, color: colors.muted },
  options: { gap: 12 },
  option: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 17,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  optionOn: { borderColor: colors.blue, backgroundColor: colors.blueTint },
  optionText: { fontSize: 14.5, fontWeight: "600", color: colors.ink },
  optionTextOn: { fontWeight: "600", color: colors.blueDark },
});
