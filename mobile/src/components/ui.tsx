import { createContext, useContext, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { Check, Clock, Minus, X } from "lucide-react-native";
import { FONT, Text } from "./Text";
import { colors } from "../theme/colors";
import { formatCents, type ChainBrand, type Terms, TERM_KEYS, TERM_LABELS, formatTermValue } from "../lib/marketplace";

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

type ButtonVariant = "gold" | "primary" | "secondary" | "success" | "emergency" | "danger" | "ghost";

const BUTTON_COLORS: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
  gold: { bg: colors.gold, fg: colors.ink, border: colors.gold },
  primary: { bg: colors.ink, fg: colors.white, border: colors.ink },
  secondary: { bg: colors.surface, fg: colors.ink, border: colors.surface },
  success: { bg: colors.blue, fg: colors.white, border: colors.blue },
  emergency: { bg: colors.red, fg: colors.white, border: colors.red },
  danger: { bg: colors.white, fg: colors.error, border: colors.error },
  ghost: { bg: "transparent", fg: colors.gray[600], border: "transparent" },
};

export function Button({
  title,
  onPress,
  variant = "primary",
  disabled,
  loading,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = BUTTON_COLORS[variant];
  const inactive = Boolean(disabled || loading);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: Boolean(loading) }}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: c.bg, borderColor: c.border },
        inactive && styles.buttonDisabled,
        pressed && !inactive && styles.buttonPressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={c.fg} />
      ) : (
        <Text style={[styles.buttonText, { color: c.fg }]}>{title}</Text>
      )}
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Layout bits
// ---------------------------------------------------------------------------

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

export function Muted({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style}>
      <Text style={styles.muted}>{children}</Text>
    </View>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  return (
    <View style={styles.errorBanner} accessibilityRole="alert">
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

export function NoticeBanner({ message }: { message: string }) {
  return (
    <View style={styles.noticeBanner}>
      <Text style={styles.noticeText}>{message}</Text>
    </View>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyText}>{children}</Text>
    </View>
  );
}

export function Loading() {
  return (
    <View style={styles.loading}>
      <ActivityIndicator size="large" color={colors.blue} />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

/** Lets an Input read its Field's label out to screen readers. */
const FieldLabel = createContext<string | undefined>(undefined);

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <FieldLabel.Provider value={label}>{children}</FieldLabel.Provider>
      {error ? <Text style={styles.fieldError}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Input({ invalid, style, ...props }: TextInputProps & { invalid?: boolean }) {
  const label = useContext(FieldLabel);
  return (
    <TextInput
      maxFontSizeMultiplier={1.4}
      accessibilityLabel={label}
      placeholderTextColor={colors.gray[400]}
      {...props}
      style={[styles.input, invalid && styles.inputInvalid, props.editable === false && styles.inputDisabled, style]}
    />
  );
}

export function Chip({
  label,
  selected,
  onPress,
  disabled,
  a11yLabel,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  /** Fuller name for screen readers when the same label repeats on a screen. */
  a11yLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityState={{ selected, disabled: Boolean(disabled) }}
      onPress={onPress}
      disabled={disabled}
      style={[styles.chip, selected && styles.chipSelected, disabled && styles.buttonDisabled]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.segmented} accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, active && styles.segmentActive]}
          >
            <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Status badge
// ---------------------------------------------------------------------------

const BOOKED = { bg: colors.blueTint, fg: colors.blueDark };
const WAITING = { bg: colors.gold, fg: colors.ink };
const CLOSED = { bg: colors.surface, fg: colors.muted };
const PROBLEM = { bg: colors.redTint, fg: "#A61B12" };

const BADGE_COLORS: Record<string, { bg: string; fg: string }> = {
  PENDING: WAITING,
  OPEN: BOOKED,
  ACCEPTED: BOOKED,
  CONFIRMED: BOOKED,
  CHECKED_IN: BOOKED,
  COMPLETED: BOOKED,
  REJECTED: PROBLEM,
  DECLINED: PROBLEM,
  CANCELLED: PROBLEM,
  NO_SHOW: PROBLEM,
  WITHDRAWN: CLOSED,
  VOIDED: CLOSED,
  EXPIRED: CLOSED,
  COUNTERED: WAITING,
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  // Every status has an icon and a word, never colour alone.
  const look = BADGE_COLORS[status];
  const Icon = status === "OPEN" || look === WAITING ? Clock : look === BOOKED ? Check : look === PROBLEM ? X : Minus;
  const c = BADGE_COLORS[status] ?? { bg: colors.gray[100], fg: colors.gray[700] };
  return (
    <View style={[styles.badge, { backgroundColor: c.bg }]}>
      <Icon size={12} color={c.fg} strokeWidth={2.6} />
      <Text style={[styles.badgeText, { color: c.fg }]}>{label ?? status.replace(/_/g, " ")}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Marketplace bits
// ---------------------------------------------------------------------------

/** Chain logo, falling back to initials (independents or a logo that fails to load). */
export function ChainLogo({
  chain,
  fallbackName,
  size = 44,
}: {
  chain: ChainBrand | null;
  fallbackName: string;
  size?: number;
}) {
  // Remember which URL failed so a corrected logoUrl is retried.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const name = chain?.name ?? fallbackName;
  const box = { width: size, height: size, borderRadius: size / 5 };
  if (chain?.logoUrl && failedUrl !== chain.logoUrl) {
    const url = chain.logoUrl;
    return (
      <Image
        source={{ uri: url }}
        style={[styles.logo, box]}
        resizeMode="contain"
        onError={() => setFailedUrl(url)}
        accessibilityRole="image"
        accessibilityLabel={`${name} logo`}
      />
    );
  }
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <View style={[styles.logoFallback, box]} accessibilityLabel={name}>
      <Text fixed style={[styles.logoInitials, { fontSize: size / 2.8 }]}>{initials || "?"}</Text>
    </View>
  );
}

/** The reward split in words: "$10.00 base + $5.00 boost" (base alone when there is no boost). */
export function rewardBreakdown(baseCents: number, boostCents: number, boostSuffix = ""): string {
  const base = `${formatCents(baseCents)} base`;
  return boostCents > 0 ? `${base} + ${formatCents(boostCents)} boost${boostSuffix}` : base;
}

/** Shift reward: the total, then its base + boost breakdown. */
export function RewardPill({
  baseCents,
  boostCents,
  totalCents,
}: {
  baseCents: number;
  boostCents: number;
  totalCents: number;
}) {
  const breakdown = rewardBreakdown(baseCents, boostCents);
  return (
    <View style={styles.reward} accessible accessibilityLabel={`${formatCents(totalCents)} RxRewards, ${breakdown}`}>
      <Text style={styles.rewardText}>
        +{formatCents(totalCents)} RxRewards <Text nested style={styles.rewardBreakdown}>({breakdown})</Text>
      </Text>
    </View>
  );
}

/** Every negotiable term as label/value rows. */
export function TermsSummary({ terms }: { terms: Terms }) {
  return (
    <View style={styles.termsTable}>
      {TERM_KEYS.map((k) => (
        <View key={k} style={styles.termRow}>
          <Text style={styles.termLabel}>{TERM_LABELS[k]}</Text>
          <Text style={styles.termValue}>{formatTermValue(k, terms)}</Text>
        </View>
      ))}
    </View>
  );
}

/** Baseline vs proposed, changed terms only. */
export function TermsDiff({
  original,
  proposed,
  originalLabel,
  proposedLabel,
}: {
  original: Terms;
  proposed: Terms;
  originalLabel: string;
  proposedLabel: string;
}) {
  const changed = TERM_KEYS.filter((k) => formatTermValue(k, original) !== formatTermValue(k, proposed));
  if (changed.length === 0) return <Text style={styles.muted}>No term changes.</Text>;
  return (
    <View style={styles.termsTable}>
      {changed.map((k) => (
        <View key={k} style={styles.diffRow}>
          <Text style={styles.termLabel}>{TERM_LABELS[k]}</Text>
          <Text style={styles.diffOld}>
            {originalLabel}: {formatTermValue(k, original)}
          </Text>
          <Text style={styles.diffNew}>
            {proposedLabel}: {formatTermValue(k, proposed)}
          </Text>
        </View>
      ))}
    </View>
  );
}

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { padding: 20, gap: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 8, marginTop: 12 },
  title: { fontSize: 20, fontWeight: "800", color: colors.navy },
  body: { fontSize: 14, color: colors.gray[700] },
  small: { fontSize: 12, color: colors.gray[500] },
  link: { color: colors.blue, fontSize: 14, fontWeight: "600" },
});

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonDisabled: { opacity: 0.5 },
  buttonPressed: { opacity: 0.8 },
  buttonText: { fontSize: 15.5, fontWeight: "700", textAlign: "center" },
  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.line,
    padding: 16,
  },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: colors.navy, marginBottom: 6 },
  muted: { fontSize: 13, color: colors.gray[500] },
  errorBanner: { backgroundColor: colors.redTint, borderRadius: 16, padding: 14 },
  errorText: { color: "#A61B12", fontSize: 14 },
  noticeBanner: { backgroundColor: colors.blueTint, borderRadius: 16, padding: 14 },
  noticeText: { color: colors.navy, fontSize: 14 },
  empty: { padding: 32, alignItems: "center" },
  emptyText: { color: colors.gray[500], fontSize: 14, textAlign: "center" },
  loading: { flex: 1, justifyContent: "center", alignItems: "center", padding: 32 },
  field: { gap: 4 },
  label: { fontSize: 13, fontWeight: "600", color: colors.gray[700] },
  hint: { fontSize: 12, color: colors.gray[500] },
  fieldError: { fontSize: 12, color: colors.error },
  input: {
    borderWidth: 1.5,
    borderColor: colors.surface,
    borderRadius: 27,
    minHeight: 54,
    paddingHorizontal: 20,
    paddingVertical: 14,
    fontSize: 16,
    fontFamily: FONT.regular,
    // iOS reuses text boxes and keeps the last spacing unless a value is given.
    letterSpacing: 0,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  inputInvalid: { borderColor: colors.error },
  inputDisabled: { backgroundColor: colors.gray[100], color: colors.gray[400] },
  chip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  chipSelected: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipText: { fontSize: 14, fontWeight: "600", color: colors.ink },
  chipTextSelected: { color: colors.white, fontWeight: "600" },
  segmented: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: 999,
    padding: 4,
  },
  segment: { flex: 1, minHeight: 44, justifyContent: "center", borderRadius: 999, alignItems: "center" },
  segmentActive: { backgroundColor: colors.white },
  segmentText: { textAlign: "center", fontSize: 14, color: colors.gray[600] },
  segmentTextActive: { color: colors.navy, fontWeight: "700" },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignSelf: "flex-start",
  },
  badgeText: { fontSize: 11, fontWeight: "700" },
  logo: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.gray[200] },
  logoFallback: { backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  logoInitials: { color: colors.ink, fontWeight: "800" },
  reward: {
    alignSelf: "flex-start",
    backgroundColor: colors.goldTint,
    // Not a full 999 radius: the base + boost breakdown can wrap to two lines on narrow cards.
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 1,
  },
  rewardText: { color: colors.goldText, fontSize: 12, fontWeight: "600" },
  rewardBreakdown: { fontWeight: "400" },
  termsTable: { gap: 6 },
  termRow: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  termLabel: { fontSize: 13, color: colors.gray[600], flexShrink: 1 },
  termValue: { fontSize: 13, color: colors.ink, fontWeight: "600", textAlign: "right" },
  diffRow: { gap: 2, paddingVertical: 2 },
  diffOld: { fontSize: 13, color: colors.gray[500] },
  diffNew: { fontSize: 13, color: colors.ink, fontWeight: "600" },
});
