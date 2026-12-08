import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { colors } from "../theme/colors";
import { formatCents, type ChainBrand, type Terms, TERM_KEYS, TERM_LABELS, formatTermValue } from "../lib/marketplace";

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

type ButtonVariant = "primary" | "secondary" | "success" | "danger" | "ghost";

const BUTTON_COLORS: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.blue, fg: colors.white, border: colors.blue },
  secondary: { bg: colors.white, fg: colors.navy, border: colors.gray[300] },
  success: { bg: colors.success, fg: colors.white, border: colors.success },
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
      {children}
      {error ? <Text style={styles.fieldError}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Input({ invalid, style, ...props }: TextInputProps & { invalid?: boolean }) {
  return (
    <TextInput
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
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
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

const BADGE_COLORS: Record<string, { bg: string; fg: string }> = {
  PENDING: { bg: "#FEF3C7", fg: "#92400E" },
  OPEN: { bg: "#DBEAFE", fg: "#1E40AF" },
  ACCEPTED: { bg: "#DCFCE7", fg: "#166534" },
  CONFIRMED: { bg: "#DCFCE7", fg: "#166534" },
  CHECKED_IN: { bg: "#DBEAFE", fg: "#1E40AF" },
  COMPLETED: { bg: "#E0E7FF", fg: "#3730A3" },
  REJECTED: { bg: "#FEE2E2", fg: "#991B1B" },
  DECLINED: { bg: "#FEE2E2", fg: "#991B1B" },
  CANCELLED: { bg: "#FEE2E2", fg: "#991B1B" },
  NO_SHOW: { bg: "#FEE2E2", fg: "#991B1B" },
  WITHDRAWN: { bg: colors.gray[100], fg: colors.gray[600] },
  VOIDED: { bg: colors.gray[100], fg: colors.gray[600] },
  EXPIRED: { bg: colors.gray[100], fg: colors.gray[600] },
  COUNTERED: { bg: "#EDE9FE", fg: "#5B21B6" },
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const c = BADGE_COLORS[status] ?? { bg: colors.gray[100], fg: colors.gray[700] };
  return (
    <View style={[styles.badge, { backgroundColor: c.bg }]}>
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
      <Text style={[styles.logoInitials, { fontSize: size / 2.8 }]}>{initials || "?"}</Text>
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
    <View style={styles.reward} accessible accessibilityLabel={`${formatCents(totalCents)} reward, ${breakdown}`}>
      <Text style={styles.rewardText}>
        {formatCents(totalCents)} reward <Text style={styles.rewardBreakdown}>({breakdown})</Text>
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
  screen: { flex: 1, backgroundColor: colors.gray[50] },
  content: { padding: 16, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 8, marginTop: 12 },
  title: { fontSize: 18, fontWeight: "700", color: colors.navy },
  body: { fontSize: 14, color: colors.gray[700] },
  small: { fontSize: 12, color: colors.gray[500] },
  link: { color: colors.blue, fontSize: 14, fontWeight: "600" },
});

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonDisabled: { opacity: 0.5 },
  buttonPressed: { opacity: 0.8 },
  buttonText: { fontSize: 15, fontWeight: "600" },
  card: {
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.gray[200],
    padding: 14,
  },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: colors.navy, marginBottom: 6 },
  muted: { fontSize: 13, color: colors.gray[500] },
  errorBanner: { backgroundColor: "#FEF2F2", borderColor: "#FECACA", borderWidth: 1, borderRadius: 8, padding: 10 },
  errorText: { color: colors.error, fontSize: 14 },
  noticeBanner: { backgroundColor: "#EFF6FF", borderColor: "#BFDBFE", borderWidth: 1, borderRadius: 8, padding: 10 },
  noticeText: { color: colors.navy, fontSize: 14 },
  empty: { padding: 32, alignItems: "center" },
  emptyText: { color: colors.gray[500], fontSize: 14, textAlign: "center" },
  loading: { flex: 1, justifyContent: "center", alignItems: "center", padding: 32 },
  field: { gap: 4 },
  label: { fontSize: 13, fontWeight: "600", color: colors.gray[700] },
  hint: { fontSize: 12, color: colors.gray[500] },
  fieldError: { fontSize: 12, color: colors.error },
  input: {
    borderWidth: 1,
    borderColor: colors.gray[300],
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.white,
  },
  inputInvalid: { borderColor: colors.error },
  inputDisabled: { backgroundColor: colors.gray[100], color: colors.gray[400] },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.gray[300],
    backgroundColor: colors.white,
  },
  chipSelected: { backgroundColor: colors.blue, borderColor: colors.blue },
  chipText: { fontSize: 13, color: colors.gray[700] },
  chipTextSelected: { color: colors.white, fontWeight: "600" },
  segmented: {
    flexDirection: "row",
    backgroundColor: colors.gray[100],
    borderRadius: 10,
    padding: 3,
  },
  segment: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: "center" },
  segmentActive: { backgroundColor: colors.white },
  segmentText: { fontSize: 14, color: colors.gray[600] },
  segmentTextActive: { color: colors.navy, fontWeight: "700" },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, alignSelf: "flex-start" },
  badgeText: { fontSize: 11, fontWeight: "700" },
  logo: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.gray[200] },
  logoFallback: { backgroundColor: colors.navy, alignItems: "center", justifyContent: "center" },
  logoInitials: { color: colors.white, fontWeight: "700" },
  reward: {
    alignSelf: "flex-start",
    backgroundColor: "#ECFDF5",
    // Not a full 999 radius: the base + boost breakdown can wrap to two lines on narrow cards.
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 1,
  },
  rewardText: { color: "#047857", fontSize: 12, fontWeight: "600" },
  rewardBreakdown: { fontWeight: "400" },
  termsTable: { gap: 6 },
  termRow: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  termLabel: { fontSize: 13, color: colors.gray[600], flexShrink: 1 },
  termValue: { fontSize: 13, color: colors.ink, fontWeight: "600", textAlign: "right" },
  diffRow: { gap: 2, paddingVertical: 2 },
  diffOld: { fontSize: 13, color: colors.gray[500] },
  diffNew: { fontSize: 13, color: colors.ink, fontWeight: "600" },
});
