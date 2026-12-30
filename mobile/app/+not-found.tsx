import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { MapPinOff } from "lucide-react-native";
import { EmptyPanel } from "../src/components/kit";
import { Button } from "../src/components/ui";
import { colors } from "../src/theme/colors";

/** An old or mistyped link. Without this, Expo Router shows its own developer page. */
export default function NotFound() {
  const router = useRouter();
  return (
    <View style={styles.screen}>
      <EmptyPanel icon={MapPinOff} title="We can't find that page" text="The link may be old or incomplete.">
        <Button title="Go to home" onPress={() => router.replace("/")} />
      </EmptyPanel>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "center", padding: 20, backgroundColor: colors.white },
});
