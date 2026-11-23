import { Tabs } from "expo-router";
import { Text } from "react-native";
import { colors } from "../../src/theme/colors";

function TabIcon({ name, focused }: { name: string; focused: boolean }) {
  const icons: Record<string, string> = {
    Shifts: "🔍",
    "My Shifts": "📋",
    Profile: "👤",
    Credentials: "🎓",
    Alerts: "🔔",
  };
  return (
    <Text style={{ fontSize: 22, opacity: focused ? 1 : 0.5 }}>
      {icons[name] ?? "•"}
    </Text>
  );
}

export default function WorkerLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.navy },
        headerTintColor: colors.white,
        headerTitleStyle: { fontWeight: "600" },
        tabBarActiveTintColor: colors.blue,
        tabBarInactiveTintColor: colors.gray[400],
        tabBarStyle: { borderTopColor: colors.gray[200] },
      }}
    >
      <Tabs.Screen
        name="shifts"
        options={{
          title: "Find Shifts",
          tabBarIcon: ({ focused }) => <TabIcon name="Shifts" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="my-shifts"
        options={{
          title: "My Shifts",
          tabBarIcon: ({ focused }) => <TabIcon name="My Shifts" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Profile",
          tabBarIcon: ({ focused }) => <TabIcon name="Profile" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="credentials"
        options={{
          title: "Credentials",
          tabBarIcon: ({ focused }) => <TabIcon name="Credentials" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="alerts"
        options={{
          title: "Alerts",
          tabBarIcon: ({ focused }) => <TabIcon name="Alerts" focused={focused} />,
        }}
      />
    </Tabs>
  );
}
