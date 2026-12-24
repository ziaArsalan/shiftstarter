import { useCallback, useRef, useState, type ComponentRef } from "react";
import { AppState, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { BackButton, BottomBar, PageTitle, SkeletonCards, useTopInset } from "../../../src/components/kit";
import { Text } from "../../../src/components/Text";
import { Button, ErrorBanner, Input, ui } from "../../../src/components/ui";
import { api, apiErrorText } from "../../../src/lib/api";
import { formatDate, formatDateTime, type ConversationMessages } from "../../../src/lib/marketplace";
import { colors } from "../../../src/theme/colors";

const CHECK_EVERY = 10_000;

/** Messages with the pharmacy about one booking. Checks for new ones while the screen is open. */
export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const top = useTopInset();
  const [data, setData] = useState<ConversationMessages | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  // A slow check must never replace newer messages.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const next = await api<ConversationMessages>(`/bookings/${id}/messages`);
      if (mine !== latest.current) return;
      setData(next);
      setError(null);
      if (next.messages.some((m) => !m.mine && !m.readAt)) {
        await api(`/bookings/${id}/messages/read`, { method: "POST" }).catch(() => undefined);
      }
    } catch (err) {
      if (mine === latest.current) setError(apiErrorText(err));
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
      const timer = setInterval(() => {
        if (AppState.currentState === "active") void load();
      }, CHECK_EVERY);
      return () => clearInterval(timer);
    }, [load]),
  );

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const next = await api<ConversationMessages>(`/bookings/${id}/messages`, { method: "POST", body: { body } });
      latest.current++;
      setData(next);
      setText("");
      setError(null);
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <KeyboardAvoidingView style={ui.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        ref={list}
        contentContainerStyle={[ui.content, { paddingTop: top }]}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
      >
        <View>
          <BackButton />
        </View>
        {data ? (
          <>
            <PageTitle title={data.title} sub={`${data.shiftTitle} · ${formatDate(data.shiftDate)}`} />
            {data.messages.length === 0 ? (
              <Text style={styles.note}>
                {data.canSend ? "No messages yet. Ask the pharmacy anything about this shift." : "There are no messages for this booking."}
              </Text>
            ) : (
              data.messages.map((m) => (
                <View key={m.id} accessible style={[styles.item, m.mine ? styles.right : styles.left]}>
                  <View style={[styles.bubble, m.mine ? styles.bubbleMine : styles.bubbleTheirs]}>
                    <Text style={[styles.body, m.mine && styles.bodyMine]}>{m.body}</Text>
                  </View>
                  <Text style={styles.meta}>
                    {!m.mine && m.senderName ? `${m.senderName} · ` : ""}
                    {formatDateTime(m.createdAt)}
                    {m.mine && m.readAt ? " · Read" : ""}
                  </Text>
                </View>
              ))
            )}
            {!data.canSend ? <Text style={styles.note}>This booking was cancelled, so you can&apos;t send new messages.</Text> : null}
          </>
        ) : error ? null : (
          <SkeletonCards count={2} />
        )}
        {error ? <ErrorBanner message={error} /> : null}
      </ScrollView>
      {data?.canSend ? (
        <BottomBar>
          <View style={styles.compose}>
            <Input
              value={text}
              onChangeText={setText}
              placeholder="Write a message"
              accessibilityLabel="Your message"
              multiline
              maxLength={2000}
              style={styles.input}
            />
            <Button title="Send" onPress={() => void send()} loading={sending} disabled={!text.trim()} />
          </View>
        </BottomBar>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  item: { maxWidth: "85%", gap: 4 },
  left: { alignSelf: "flex-start", alignItems: "flex-start" },
  right: { alignSelf: "flex-end", alignItems: "flex-end" },
  bubble: { borderRadius: 18, paddingHorizontal: 15, paddingVertical: 10 },
  bubbleMine: { backgroundColor: colors.blue },
  bubbleTheirs: { backgroundColor: colors.surface },
  body: { fontSize: 15.5, lineHeight: 22, color: colors.ink },
  bodyMine: { color: colors.white },
  meta: { fontSize: 12.5, color: colors.muted },
  note: { fontSize: 14.5, lineHeight: 21, color: colors.muted },
  compose: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  input: { flex: 1, maxHeight: 120 },
});
