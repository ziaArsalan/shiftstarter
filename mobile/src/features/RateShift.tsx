import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Star } from "lucide-react-native";
import { Panel } from "../components/kit";
import { Text } from "../components/Text";
import { Button, ErrorBanner, Field, Input } from "../components/ui";
import { api, apiErrorText } from "../lib/api";
import type { Booking } from "../lib/marketplace";
import { colors } from "../theme/colors";

const VALUES = [1, 2, 3, 4, 5];

function Stars({ rating }: { rating: number }) {
  return (
    <View style={styles.stars} accessible accessibilityLabel={`${rating} out of 5 stars`}>
      {VALUES.map((v) => (
        <Star key={v} size={18} color={v <= rating ? colors.gold : colors.gray[300]} fill={v <= rating ? colors.gold : "none"} />
      ))}
    </View>
  );
}

/** On a finished shift: rate the pharmacy once, and see both ratings. */
export function RateShift({ b, onRated }: { b: Booking; onRated: (b: Booking) => void }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const review = b.review;
  if (!review || (!review.canReview && !review.given && !review.received)) return null;

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ booking: Booking }>(`/bookings/${b.id}/review`, {
        method: "POST",
        body: { rating, comment: comment.trim() || undefined },
      });
      onRated(r.booking);
    } catch (err) {
      setError(apiErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel style={styles.gap}>
      {review.canReview ? (
        <>
          <Text style={styles.title}>How was this pharmacy?</Text>
          <View style={styles.pick} accessibilityRole="radiogroup">
            {VALUES.map((v) => (
              <Pressable
                key={v}
                accessibilityRole="radio"
                accessibilityState={{ checked: rating === v }}
                accessibilityLabel={`${v} star${v === 1 ? "" : "s"}`}
                onPress={() => setRating(v)}
                style={styles.star}
              >
                <Star size={34} color={v <= rating ? colors.gold : colors.gray[400]} fill={v <= rating ? colors.gold : "none"} />
              </Pressable>
            ))}
          </View>
          {rating > 0 ? (
            <>
              <Field label="Comment (optional)" hint="The pharmacy sees your stars and comment. You can't change a rating after sending it.">
                <Input value={comment} onChangeText={setComment} multiline maxLength={500} style={styles.multiline} />
              </Field>
              <Button title="Send rating" onPress={() => void send()} loading={busy} />
            </>
          ) : null}
          {error ? <ErrorBanner message={error} /> : null}
        </>
      ) : null}
      {review.given ? <Given label="You rated the pharmacy" {...review.given} /> : null}
      {review.received ? <Given label="The pharmacy rated you" {...review.received} /> : null}
    </Panel>
  );
}

function Given({ label, rating, comment }: { label: string; rating: number; comment: string | null }) {
  return (
    <View style={styles.given}>
      <Text style={styles.title}>{label}</Text>
      <Stars rating={rating} />
      {comment ? <Text style={styles.body}>“{comment}”</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  title: { fontSize: 16, fontWeight: "700", color: colors.ink },
  body: { fontSize: 14.5, lineHeight: 21, color: colors.muted },
  pick: { flexDirection: "row", justifyContent: "space-between" },
  star: { width: 52, height: 52, alignItems: "center", justifyContent: "center" },
  stars: { flexDirection: "row", gap: 3 },
  given: { gap: 6 },
  multiline: { backgroundColor: colors.white, minHeight: 84, textAlignVertical: "top", borderRadius: 18 },
});
