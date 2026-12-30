import { useState } from "react";
import { Image, Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { BriefcaseMedical, Check, ChevronRight, Star, Store } from "lucide-react-native";
import { Text } from "../../src/components/Text";
import { Badge, Banner, BottomBar, LogoTile, StatusBarStrip, useTopInset } from "../../src/components/kit";
import { Button } from "../../src/components/ui";
import { WEB_URL } from "../../src/lib/config";
import { colors } from "../../src/theme/colors";

/**
 * Welcome and role choice (mockup 1). Pharmacies register on the web, so that
 * card opens the web app. Reward amounts are left out: they come from the API,
 * which needs a sign-in.
 */
export default function WelcomeScreen() {
  const router = useRouter();
  const top = useTopInset();
  const [role, setRole] = useState<"worker" | "pharmacy">("worker");

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: top }]}>
        <View style={styles.bar}>
          <LogoTile />
          <View style={styles.barActions}>
            <Pressable accessibilityRole="button" onPress={() => router.push("/(auth)/login")} style={styles.login}>
              <Text style={styles.loginText}>Log in</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => router.push("/(auth)/register")} style={styles.signup}>
              <Text style={styles.signupText}>Sign up</Text>
            </Pressable>
          </View>
        </View>

        <Image
          source={require("../../assets/logo.png")}
          style={styles.logo}
          resizeMode="contain"
          accessibilityLabel="Shift Starter"
        />
        <View style={styles.center}>
          <Badge label="RxRewards on every completed shift" tone="gold" icon={Star} />
        </View>

        <View style={styles.gap}>
          <Text style={styles.title} accessibilityRole="header">
            Every shift{"\n"}pays twice.
          </Text>
          <Text style={styles.body}>
            Pick up relief shifts near you, get paid in full, and earn RxRewards on every completed shift.
          </Text>
        </View>

        <RoleCard
          icon={BriefcaseMedical}
          title="I'm a pharmacy worker"
          text="Pharmacist, technician, assistant, intern or student"
          selected={role === "worker"}
          onPress={() => setRole("worker")}
        />
        <RoleCard
          icon={Store}
          title="I operate a pharmacy"
          text="Post shifts and hire relief staff on the web"
          selected={role === "pharmacy"}
          onPress={() => setRole("pharmacy")}
        />

        <Banner tone="gold" title="RxRewards are separate from your pay, always">
          You also get a signup bonus once your registration is verified. Redeem your RxRewards for a gift card when you
          reach the minimum.
        </Banner>
        <Text style={styles.small}>No fees for you · You keep 100% of the agreed pay</Text>
      </ScrollView>
      <StatusBarStrip />
      <BottomBar>
        <Button
          title={role === "worker" ? "Get started" : `Open ${WEB_URL.replace(/^https?:\/\//, "")}`}
          onPress={() => (role === "worker" ? router.push("/(auth)/register") : void Linking.openURL(WEB_URL))}
          style={styles.cta}
        />
      </BottomBar>
    </View>
  );
}

function RoleCard({
  icon: Icon,
  title,
  text,
  selected,
  onPress,
}: {
  icon: typeof Store;
  title: string;
  text: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.role, selected && styles.roleOn]}
    >
      <View style={[styles.roleIcon, selected && styles.roleIconOn]}>
        <Icon size={24} color={selected ? colors.white : colors.ink} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.roleTitle}>{title}</Text>
        <Text style={styles.roleText}>{text}</Text>
      </View>
      {selected ? <Check size={22} color={colors.blue} /> : <ChevronRight size={22} color={colors.gray[400]} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.white },
  content: { paddingHorizontal: 20, paddingBottom: 24, gap: 14 },
  gap: { gap: 8 },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.ink,
    borderRadius: 18,
    padding: 12,
  },
  barActions: { flexDirection: "row", gap: 8 },
  login: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: "#3A3B42",
  },
  loginText: { color: colors.white, fontSize: 15, fontWeight: "700" },
  signup: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: colors.white,
  },
  signupText: { color: colors.ink, fontSize: 15, fontWeight: "700" },
  logo: { width: "100%", height: 170, marginTop: 10 },
  center: { flexDirection: "row", justifyContent: "center" },
  title: { fontSize: 34, lineHeight: 38, fontWeight: "800", letterSpacing: -1, color: colors.ink },
  body: { fontSize: 16, lineHeight: 24, color: colors.muted },
  role: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderWidth: 2,
    borderColor: colors.line,
    borderRadius: 18,
    padding: 16,
  },
  roleOn: { borderColor: colors.blue, backgroundColor: colors.blueTint },
  roleIcon: {
    width: 50,
    height: 50,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  roleIconOn: { backgroundColor: colors.ink },
  roleTitle: { fontSize: 17, fontWeight: "700", color: colors.ink },
  roleText: { fontSize: 14, lineHeight: 20, color: colors.muted },
  small: { fontSize: 13.5, color: colors.muted, textAlign: "center" },
  cta: { minHeight: 56 },
});
