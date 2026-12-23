import { Linking, ScrollView } from "react-native";
import { GraduationCap } from "lucide-react-native";
import { BackButton, EmptyPanel, PageTitle, useTopInset } from "../../src/components/kit";
import { Button, ui } from "../../src/components/ui";
import { WEB_URL } from "../../src/lib/config";

/** Uploading and tracking documents in the app is phase 2 (mockup 4); the web does it today. */
export default function WorkerCredentialsScreen() {
  const top = useTopInset();
  return (
    <ScrollView style={ui.screen} contentContainerStyle={[ui.content, { paddingTop: top }]}>
      <BackButton />
      <PageTitle title="Documents" />
      <EmptyPanel
        icon={GraduationCap}
        title="Manage documents on the website"
        text="Upload your documents and check their review status there. This moves into the app soon."
      >
        <Button title="Open the website" onPress={() => void Linking.openURL(`${WEB_URL}/worker/credentials`)} />
      </EmptyPanel>
    </ScrollView>
  );
}
