import { type ReactNode } from "react";
import { Image, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Star,
  WifiOff,
  Zap,
  type LucideIcon,
} from "lucide-react-native";
import { Text, useLargeText } from "./Text";
import { ChainLogo } from "./ui";
import { colors } from "../theme/colors";
import { WORKER_ROLE_LABELS, type Shift } from "../lib/marketplace";
import { dayLabel, dollars, dollarsFromCents, hoursLabel, isEmergency, rate, shiftPay, storeName, timeRange } from "../lib/shifts";

/** Building blocks from the approved mobile mockups (docs/mobile-ui). */

// --- Page frame ------------------------------------------------------------

export function useTopInset(): number {
  return useSafeAreaInsets().top + 8;
}

export function BackButton({ onPress }: { onPress?: () => void }) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={onPress ?? (() => (router.canGoBack() ? router.back() : router.replace("/")))}
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}
    >
      <ChevronLeft size={22} color={colors.ink} />
    </Pressable>
  );
}

export function PageTitle({ eyebrow, title, sub }: { eyebrow?: string; title: string; sub?: string }) {
  return (
    <View style={styles.titleBlock}>
      {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
      <Text style={styles.pageTitle} accessibilityRole="header">
        {title}
      </Text>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </View>
  );
}

export function Heading({ children, action }: { children: ReactNode; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={styles.headingRow}>
      <Text style={styles.heading} accessibilityRole="header">
        {children}
      </Text>
      {action ? (
        <Pressable accessibilityRole="link" onPress={action.onPress} hitSlop={14}>
          <Text style={styles.link}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** The one main action of a screen, fixed to the bottom. */
export function BottomBar({ children, note }: { children: ReactNode; note?: string }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.bottomBar, { paddingBottom: Math.max(bottom, 14) }]}>
      {children}
      {note ? <Text style={styles.bottomNote}>{note}</Text> : null}
    </View>
  );
}

// --- Badges and banners ------------------------------------------------------

type Tone = "red" | "gold" | "goldTint" | "blue" | "grey";
const TONES: Record<Tone, { bg: string; fg: string }> = {
  red: { bg: colors.red, fg: colors.white },
  gold: { bg: colors.gold, fg: colors.ink },
  goldTint: { bg: colors.goldTint, fg: colors.goldText },
  blue: { bg: colors.blueTint, fg: colors.blueDark },
  grey: { bg: colors.surface, fg: colors.muted },
};

export function Badge({ label, tone, icon: Icon }: { label: string; tone: Tone; icon?: LucideIcon }) {
  const c = TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor: c.bg }]}>
      {Icon ? <Icon size={13} color={c.fg} strokeWidth={2.4} /> : null}
      <Text style={[styles.badgeText, { color: c.fg }]}>{label.toUpperCase()}</Text>
    </View>
  );
}

/** Emergency, boost and base reward, always as separate from pay. */
export function ShiftBadges({ shift }: { shift: Shift }) {
  return (
    <View style={styles.badges}>
      {isEmergency(shift) ? <Badge label="Emergency" tone="red" icon={Zap} /> : null}
      {shift.rewardBoostCents > 0 ? (
        <Badge label={`+${dollarsFromCents(shift.rewardBoostCents)} RxRewards boost`} tone="gold" />
      ) : null}
      {shift.baseRewardCents > 0 ? (
        <Badge label={`+${dollarsFromCents(shift.baseRewardCents)} RxRewards`} tone="goldTint" icon={Star} />
      ) : null}
    </View>
  );
}

const BANNERS = {
  blue: { bg: colors.blueTint, icon: Info },
  gold: { bg: colors.goldTint, icon: Star },
  red: { bg: colors.redTint, icon: Clock },
} as const;

export function Banner({
  tone,
  title,
  children,
  icon,
  onPress,
}: {
  tone: keyof typeof BANNERS;
  title: string;
  children?: ReactNode;
  icon?: LucideIcon;
  onPress?: () => void;
}) {
  const Icon = icon ?? BANNERS[tone].icon;
  const body = (
    <>
      <Icon size={22} color={colors.ink} />
      <View style={styles.flex}>
        <Text style={styles.bannerTitle}>{title}</Text>
        {children ? <Text style={styles.bannerText}>{children}</Text> : null}
      </View>
      {onPress ? <ChevronRight size={20} color={colors.ink} /> : null}
    </>
  );
  const look = [styles.banner, { backgroundColor: BANNERS[tone].bg }];
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [look, pressed && styles.pressed]}>
      {body}
    </Pressable>
  ) : (
    <View style={look}>{body}</View>
  );
}

export function OfflineBanner() {
  return (
    <Banner tone="blue" icon={WifiOff} title="You're offline">
      Showing your last saved schedule and rewards.
    </Banner>
  );
}

// --- Rows --------------------------------------------------------------------

export function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, label.length <= 10 && styles.rowShort]}>{label}</Text>
      {/* A short answer such as "Yes" never breaks, however long its question is. */}
      <Text style={[styles.rowValue, value.length <= 14 && styles.rowShort]}>{value}</Text>
    </View>
  );
}

export function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={[styles.row, styles.total]}>
      <Text style={styles.totalText}>{label}</Text>
      <Text style={styles.totalText}>{value}</Text>
    </View>
  );
}

export function Bullets({ items }: { items: string[] }) {
  return (
    <View style={styles.bullets}>
      {items.map((t) => (
        <View key={t} style={styles.bullet}>
          <Text style={styles.sub}>•</Text>
          <Text style={[styles.sub, styles.flex]}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.panel, style]}>{children}</View>;
}

export function CheckRow({ checked, onPress, label }: { checked: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onPress}
      style={styles.checkRow}
    >
      <View style={[styles.checkbox, checked && styles.checkboxOn]}>
        {checked ? <Check size={18} color={colors.white} strokeWidth={3} /> : null}
      </View>
      <Text style={[styles.sub, styles.flex]}>{label}</Text>
    </Pressable>
  );
}

// --- Shifts ------------------------------------------------------------------

/** Pharmacy, when, and how far: the header used on detail, apply and status. */
export function StoreHeader({ shift, sub }: { shift: Shift; sub?: string }) {
  return (
    <View style={styles.store}>
      <ChainLogo chain={shift.chain} fallbackName={shift.organization.name} size={56} />
      <View style={styles.flex}>
        <Text style={styles.cardTitle}>{storeName(shift)}</Text>
        <Text style={styles.meta}>
          {sub ?? `${WORKER_ROLE_LABELS[shift.roleRequired]} · ${dayLabel(shift.startAt)} · ${timeRange(shift)}`}
        </Text>
      </View>
    </View>
  );
}

/** Total pay first, then rate and hours. */
export function ShiftCard({ shift, onPress }: { shift: Shift; onPress: () => void }) {
  const pay = dollars(shiftPay(shift));
  const when = `${dayLabel(shift.startAt)} · ${timeRange(shift)}`;
  const large = useLargeText();
  const payBlock = (
    <View style={[styles.pay, large && styles.payBelow]}>
      <Text style={styles.payTotal}>{pay}</Text>
      <Text style={styles.payMeta}>
        {rate(shift)} · {hoursLabel(shift)}
      </Text>
    </View>
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${storeName(shift)}, ${WORKER_ROLE_LABELS[shift.roleRequired]}, ${when}, ${pay} pay`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.store}>
        <ChainLogo chain={shift.chain} fallbackName={shift.organization.name} size={52} />
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>{storeName(shift)}</Text>
          <Text style={styles.meta}>{WORKER_ROLE_LABELS[shift.roleRequired]}</Text>
          <Text style={styles.meta}>{when}</Text>
          <Text style={styles.meta}>
            {shift.location.city}
            {shift.distanceKm !== null ? ` · ${shift.distanceKm} km` : ""}
          </Text>
        </View>
        {large ? null : payBlock}
      </View>
      {large ? payBlock : null}
      <ShiftBadges shift={shift} />
    </Pressable>
  );
}

// --- Timeline ----------------------------------------------------------------

export interface Step {
  title: string;
  text: string;
  state: "done" | "now" | "later" | "reward" | "stopped";
  icon: LucideIcon;
}

export function Timeline({ steps }: { steps: Step[] }) {
  return (
    <View>
      {steps.map((s, i) => {
        const Icon = s.state === "done" ? Check : s.icon;
        const look = {
          done: { bg: colors.blue, border: colors.blue, fg: colors.white },
          now: { bg: colors.white, border: colors.blue, fg: colors.blue },
          later: { bg: colors.surface, border: colors.gray[300], fg: colors.gray[400] },
          reward: { bg: colors.gold, border: colors.gold, fg: colors.ink },
          stopped: { bg: colors.redTint, border: colors.red, fg: colors.red },
        }[s.state];
        return (
          <View key={s.title} style={styles.step}>
            <View style={styles.stepRail}>
              <View style={[styles.stepDot, { backgroundColor: look.bg, borderColor: look.border }]}>
                <Icon size={15} color={look.fg} strokeWidth={2.4} />
              </View>
              {i < steps.length - 1 ? <View style={styles.stepLine} /> : null}
            </View>
            <View style={styles.stepBody}>
              <Text style={styles.cardTitle}>{s.title}</Text>
              <Text style={styles.meta}>{s.text}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

// --- Loading and empty -------------------------------------------------------

export function SkeletonCards({ count = 3 }: { count?: number }) {
  return (
    <View style={styles.skeletons} accessible accessibilityLabel="Loading" accessibilityState={{ busy: true }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={styles.card}>
          <View style={styles.store}>
            <View style={[styles.bone, styles.boneLogo]} />
            <View style={[styles.flex, styles.boneText]}>
              <View style={[styles.bone, { width: "70%" }]} />
              <View style={[styles.bone, { width: "90%" }]} />
              <View style={[styles.bone, { width: "45%" }]} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

export function EmptyPanel({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon size={28} color={colors.muted} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{text}</Text>
      {children ? <View style={styles.emptyActions}>{children}</View> : null}
    </View>
  );
}

/** Solid strip behind the clock and battery, so scrolling content never shows through. */
export function StatusBarStrip() {
  const { top } = useSafeAreaInsets();
  return <View pointerEvents="none" style={[styles.strip, { height: top }]} />;
}

export function LogoTile({ size = 44 }: { size?: number }) {
  return (
    <View style={[styles.logoTile, { width: size, height: size, borderRadius: size / 4 }]}>
      <Image
        source={require("../../assets/logo.png")}
        style={{ width: size - 6, height: size - 10 }}
        resizeMode="contain"
        accessibilityLabel="Shift Starter"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: colors.white },
  flex: { flex: 1 },
  pressed: { opacity: 0.75 },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  titleBlock: { gap: 6 },
  eyebrow: { fontSize: 12, fontWeight: "800", letterSpacing: 1, color: colors.blue, textTransform: "uppercase" },
  pageTitle: { fontSize: 32, lineHeight: 37, fontWeight: "800", letterSpacing: -0.8, color: colors.ink },
  sub: { fontSize: 15.5, lineHeight: 22, color: colors.muted },
  headingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 6 },
  heading: { fontSize: 18, fontWeight: "800", color: colors.ink },
  link: { fontSize: 14.5, fontWeight: "700", color: colors.blue },
  bottomBar: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 8,
  },
  bottomNote: { fontSize: 13, color: colors.muted, textAlign: "center" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  badge: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  badgeText: { flexShrink: 1, fontSize: 11, fontWeight: "800", letterSpacing: 0.3 },
  banner: { flexDirection: "row", gap: 12, borderRadius: 16, padding: 16, alignItems: "flex-start" },
  bannerTitle: { fontSize: 15.5, fontWeight: "700", color: colors.ink },
  bannerText: { fontSize: 14, lineHeight: 20, color: colors.ink, marginTop: 2 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 16, paddingVertical: 8 },
  rowLabel: { fontSize: 15, color: colors.muted, flexShrink: 1 },
  rowShort: { flexShrink: 0 },
  rowValue: { fontSize: 15, fontWeight: "700", color: colors.ink, textAlign: "right", flexShrink: 1 },
  total: { borderTopWidth: 1.5, borderTopColor: colors.ink, marginTop: 6, paddingTop: 12 },
  totalText: { fontSize: 16.5, fontWeight: "800", color: colors.ink },
  bullets: { gap: 6 },
  bullet: { flexDirection: "row", gap: 8 },
  panel: { backgroundColor: colors.surface, borderRadius: 16, padding: 16 },
  checkRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, minHeight: 44 },
  checkbox: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.gray[400],
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxOn: { backgroundColor: colors.blue, borderColor: colors.blue },
  store: { flexDirection: "row", gap: 12, alignItems: "center" },
  card: {
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  cardTitle: { fontSize: 16, fontWeight: "700", color: colors.ink },
  meta: { fontSize: 13.5, lineHeight: 19, color: colors.muted },
  pay: { alignItems: "flex-end" },
  payBelow: { alignSelf: "flex-end" },
  payTotal: { fontSize: 21, fontWeight: "800", letterSpacing: -0.4, color: colors.ink },
  payMeta: { fontSize: 12.5, fontWeight: "600", color: colors.muted },
  step: { flexDirection: "row", gap: 12 },
  stepRail: { alignItems: "center", width: 30 },
  stepDot: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  stepLine: { flex: 1, width: 2, minHeight: 14, backgroundColor: colors.gray[300] },
  stepBody: { flex: 1, paddingBottom: 18, paddingTop: 4 },
  skeletons: { gap: 12 },
  bone: { height: 14, borderRadius: 7, backgroundColor: colors.gray[100] },
  boneLogo: { width: 52, height: 52, borderRadius: 12 },
  boneText: { gap: 8 },
  empty: { alignItems: "center", paddingVertical: 36, paddingHorizontal: 16, gap: 8 },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  emptyTitle: { fontSize: 19, fontWeight: "800", color: colors.ink, textAlign: "center" },
  emptyText: { fontSize: 15, lineHeight: 22, color: colors.muted, textAlign: "center" },
  emptyActions: { alignSelf: "stretch", marginTop: 12, gap: 10 },
  logoTile: { backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
});
