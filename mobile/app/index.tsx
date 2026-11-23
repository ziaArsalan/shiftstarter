import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { useAuth } from "../src/contexts/AuthContext";
import { colors } from "../src/theme/colors";

export default function Index() {
  const { session, role, loading } = useAuth();

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.white }}>
        <ActivityIndicator size="large" color={colors.blue} />
      </View>
    );
  }

  if (!session) return <Redirect href="/(auth)/login" />;

  if (role === "org_owner" || role === "org_member") {
    return <Redirect href="/(employer)/shifts" />;
  }

  return <Redirect href="/(worker)/shifts" />;
}
