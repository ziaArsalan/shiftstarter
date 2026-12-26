import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import {
  Bell,
  Briefcase,
  CalendarCheck,
  CalendarClock,
  ChartColumn,
  ChevronRight,
  CircleHelp,
  FileText,
  Languages,
  MapPin,
  MessageCircle,
  Monitor,
  Phone,
  ShieldCheck,
  Sparkles,
  Star,
  Wallet,
  type LucideIcon,
} from "lucide-react-native";
import { Text } from "../../../src/components/Text";
import { Badge, Banner, Heading, PageTitle, Panel, useTopInset } from "../../../src/components/kit";
import { Button, ui } from "../../../src/components/ui";
import { useAuth } from "../../../src/contexts/AuthContext";
import { WORKER_ROLE_LABELS } from "../../../src/lib/marketplace";
import { canEditRegistration, isUnderReview } from "../../../src/lib/registration";
import { SOFTWARE } from "../../../src/lib/registrationOptions";
import { initials } from "../../../src/lib/shifts";
import { colors } from "../../../src/theme/colors";

/** Each opens the same form the sign-up uses (app/(worker)/edit/[section].tsx). */
const SECTIONS: Array<{ key: string; label: string; icon: LucideIcon }> = [
  { key: "home", label: "Home area", icon: MapPin },
  { key: "contact", label: "Mobile number and alerts", icon: Phone },
  { key: "skills", label: "Skills", icon: Sparkles },
  { key: "software", label: "Software", icon: Monitor },
  { key: "languages", label: "Languages", icon: Languages },
  { key: "experience", label: "Experience", icon: Briefcase },
  { key: "availability", label: "Availability and travel", icon: CalendarClock },
];

/** Mockup 28. Ratings have their own screen. Left out: completion, on-time and "You see shifts first". */
export default function WorkerProfileScreen() {
  const router = useRouter();
  const top = useTopInset();
  const { me, user, signOut } = useAuth();
  const name = me?.profile?.fullName?.trim() || user?.email || "";
  const status = me?.worker?.registrationStatus;
  const verified = status === "VERIFIED";
  const software = (me?.worker?.knownSoftware ?? []).map((id) => SOFTWARE.find((s) => s.id === id)?.label ?? id);
  const about = [me?.worker?.city, software.slice(0, 3).join(", ")].filter(Boolean).join(" · ");

  return (
    <ScrollView style={ui.screen} contentContainerStyle={[ui.content, { paddingTop: top }]}>
      <PageTitle title="Profile" />
      <Panel style={styles.who}>
        <View style={styles.avatar}>
          <Text fixed style={styles.avatarText}>{initials(name)}</Text>
        </View>
        <View style={styles.flex}>
          <Text style={styles.name}>{name}</Text>
          {me?.worker ? <Text style={ui.body}>{WORKER_ROLE_LABELS[me.worker.workerRole]}</Text> : null}
          {about ? <Text style={ui.small}>{about}</Text> : null}
          {user?.email && user.email !== name ? <Text style={ui.small}>{user.email}</Text> : null}
        </View>
      </Panel>
      <Badge
        label={verified ? "Verified" : isUnderReview(status) ? "In review" : "Not verified yet"}
        tone={verified ? "blue" : "gold"}
      />
      {canEditRegistration(status) ? (
        <Banner tone="gold" title="Finish your registration" onPress={() => router.push("/(worker)/credentials")}>
          You can apply for shifts once it is verified.
        </Banner>
      ) : null}
      <View>
        <Item icon={Bell} label="Notifications" onPress={() => router.push("/(worker)/alerts")} />
        <Item
          icon={FileText}
          label="My applications"
          onPress={() => router.navigate("/(worker)/(tabs)/schedule/applications")}
        />
        <Item icon={MessageCircle} label="Messages" onPress={() => router.push("/(worker)/messages")} />
        <Item icon={Star} label="Ratings" onPress={() => router.push("/(worker)/ratings")} />
        <Item icon={Wallet} label="Earnings and payouts" onPress={() => router.push("/(worker)/earnings")} />
        <Item icon={ChartColumn} label="My numbers" onPress={() => router.push("/(worker)/numbers")} />
        <Item icon={CalendarCheck} label="Completed shifts" onPress={() => router.push("/(worker)/history")} />
        <Item icon={CircleHelp} label="Help and reports" onPress={() => router.push("/(worker)/support")} />
        <Item icon={ShieldCheck} label="Verification and documents" onPress={() => router.push("/(worker)/credentials")} />
      </View>
      <Heading>Your details</Heading>
      <View>
        {SECTIONS.map((s) => (
          <Item
            key={s.key}
            icon={s.icon}
            label={s.label}
            onPress={() => router.push({ pathname: "/(worker)/edit/[section]", params: { section: s.key } })}
          />
        ))}
      </View>
      <Text style={ui.small}>Your role and licence details can&apos;t be changed once they&apos;re submitted.</Text>
      <Button title="Sign out" variant="secondary" onPress={() => void signOut()} style={styles.cta} />
    </ScrollView>
  );
}

function Item({ icon: Icon, label, onPress }: { icon: LucideIcon; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
      <Icon size={22} color={colors.ink} />
      <Text style={styles.itemText}>{label}</Text>
      <ChevronRight size={20} color={colors.gray[400]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  who: { flexDirection: "row", alignItems: "center", gap: 14 },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: colors.white, fontSize: 19, fontWeight: "800" },
  name: { fontSize: 18, fontWeight: "800", color: colors.ink },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 58,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  itemText: { flex: 1, fontSize: 16, fontWeight: "600", color: colors.ink },
  cta: { minHeight: 56 },
});
