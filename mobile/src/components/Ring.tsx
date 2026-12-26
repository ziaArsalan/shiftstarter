import { StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { colors } from "../theme/colors";
import { Text } from "./Text";

/** A number in a ring. `progress` (0 to 1) only where there is a real target; otherwise the ring is whole. */
export function Ring({
  value,
  label,
  note,
  progress = 1,
  tone = "blue",
  size = 76,
}: {
  value: string;
  label: string;
  note?: string;
  progress?: number;
  tone?: "blue" | "gold";
  size?: number;
}) {
  const stroke = size / 9;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const part = Math.min(1, Math.max(0, progress));
  return (
    <View style={styles.box} accessible accessibilityLabel={`${label}: ${value}${note ? `, ${note}` : ""}`}>
      <View style={[styles.center, { width: size, height: size }]}>
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={tone === "gold" ? "#F0D68A" : colors.line}
            strokeWidth={stroke}
            fill={colors.white}
          />
          {part > 0 ? (
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={tone === "gold" ? colors.gold : colors.blue}
              strokeWidth={stroke}
              strokeDasharray={`${length * part} ${length}`}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
              fill="none"
            />
          ) : null}
        </Svg>
        <Text fixed style={[styles.value, { fontSize: size / 5.2, maxWidth: size - stroke * 2.6 }]} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Text>
      </View>
      <Text fixed style={styles.label}>{label}</Text>
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", gap: 5, flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  value: { fontWeight: "800", color: colors.ink },
  label: { fontSize: 13, fontWeight: "700", color: colors.ink, textAlign: "center" },
  note: { fontSize: 12.5, color: colors.muted, textAlign: "center" },
});
