import { Tabs } from "expo-router";
import {  } from "react-native";
import { Text } from "../../src/components/Text";
import { colors } from "../../src/theme/colors";

function TabIcon({ name, focused }: { name: string; focused: boolean }) {
  const icons: Record<string, string> = {
    Shifts: "📅",
    Inbox: "💬",
    Post: "➕",
    Alerts: "🔔",
    More: "☰",
  };
  return (
    <Text style={{ fontSize: 22, opacity: focused ? 1 : 0.5 }}>
      {icons[name] ?? "•"}
    </Text>
  );
}

export default function EmployerLayout() {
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
          title: "Shifts",
          tabBarIcon: ({ focused }) => <TabIcon name="Shifts" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="inbox"
        options={{
          title: "Inbox",
          tabBarIcon: ({ focused }) => <TabIcon name="Inbox" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="post-shift"
        options={{
          title: "Post a Shift",
          tabBarIcon: ({ focused }) => <TabIcon name="Post" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="alerts"
        options={{
          title: "Alerts",
          tabBarIcon: ({ focused }) => <TabIcon name="Alerts" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: "More",
          tabBarIcon: ({ focused }) => <TabIcon name="More" focused={focused} />,
        }}
      />
    </Tabs>
  );
}
