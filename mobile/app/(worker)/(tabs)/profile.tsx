import { Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Bell, ChevronRight, ExternalLink, FileText, GraduationCap, type LucideIcon } from "lucide-react-native";
import { Text } from "../../../src/components/Text";
import { Badge, PageTitle, Panel, useTopInset } from "../../../src/components/kit";
import { Button, ui } from "../../../src/components/ui";
import { useAuth } from "../../../src/contexts/AuthContext";
import { WEB_URL } from "../../../src/lib/config";
import { WORKER_ROLE_LABELS } from "../../../src/lib/marketplace";
import { initials } from "../../../src/lib/shifts";
import { colors } from "../../../src/theme/colors";

/** Account summary and links. Editing and ratings (mockup 28) are phase 2; until then editing opens the web. */
export default function WorkerProfileScreen() {
  const router = useRouter();
  const top = useTopInset();
  const { me, user, signOut } = useAuth();
  const name = me?.profile?.fullName?.trim() || user?.email || "";
  const verified = me?.worker?.registrationStatus === "VERIFIED";

  return (
    <ScrollView style={ui.screen} contentContainerStyle={[ui.content, { paddingTop: top }]}>
      <PageTitle title="Profile" />
      <Panel style={styles.who}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials(name)}</Text>
        </View>
        <View style={styles.flex}>
          <Text style={styles.name}>{name}</Text>
          {me?.worker ? <Text style={ui.body}>{WORKER_ROLE_LABELS[me.worker.workerRole]}</Text> : null}
          {user?.email && user.email !== name ? <Text style={ui.small}>{user.email}</Text> : null}
        </View>
      </Panel>
      <Badge label={verified ? "Verified" : "Not verified yet"} tone={verified ? "blue" : "gold"} />
      <View>
        <Item icon={Bell} label="Alerts" onPress={() => router.push("/(worker)/alerts")} />
        <Item
          icon={FileText}
          label="My applications"
          onPress={() => router.navigate("/(worker)/(tabs)/schedule/applications")}
        />
        <Item icon={GraduationCap} label="Documents" onPress={() => router.push("/(worker)/credentials")} />
        <Item icon={ExternalLink} label="Edit profile on the website" onPress={() => void Linking.openURL(`${WEB_URL}/worker/profile`)} />
      </View>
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
