import { Tabs } from "expo-router";
import { BriefcaseMedical, Calendar, Star, User, Zap } from "lucide-react-native";
import { FONT } from "../../../src/components/Text";
import { useWorkerData } from "../../../src/contexts/WorkerDataContext";
import { colors } from "../../../src/theme/colors";

export default function WorkerTabs() {
  const { emergencyCount } = useWorkerData();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontFamily: FONT.semibold, fontSize: 11 },
        // Five labels share the width, so larger text would cut them off.
        tabBarAllowFontScaling: false,
        tabBarStyle: { borderTopColor: colors.line, backgroundColor: colors.white },
        tabBarBadgeStyle: { backgroundColor: colors.red, fontFamily: FONT.bold, fontSize: 11 },
      }}
    >
      <Tabs.Screen
        name="shifts"
        options={{ title: "Shifts", tabBarIcon: ({ color }) => <BriefcaseMedical size={23} color={color} /> }}
      />
      <Tabs.Screen
        name="emergency"
        options={{
          title: "Emergency",
          tabBarBadge: emergencyCount > 0 ? emergencyCount : undefined,
          // The tab bar only reads tint colours from the open tab, so red is set here.
          tabBarIcon: () => <Zap size={23} color={colors.red} />,
          tabBarLabelStyle: { fontFamily: FONT.semibold, fontSize: 11, color: colors.red },
        }}
      />
      <Tabs.Screen
        name="rewards"
        options={{ title: "RxRewards", tabBarIcon: ({ color }) => <Star size={23} color={color} /> }}
      />
      <Tabs.Screen
        name="schedule"
        options={{ title: "Schedule", tabBarIcon: ({ color }) => <Calendar size={23} color={color} /> }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: "Profile", tabBarIcon: ({ color }) => <User size={23} color={color} /> }}
      />
    </Tabs>
  );
}
