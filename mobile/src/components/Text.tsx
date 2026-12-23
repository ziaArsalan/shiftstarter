import { StyleSheet, Text as RNText, type TextProps, type TextStyle } from "react-native";

/**
 * Inter, loaded in app/_layout.tsx. Each weight is its own font family, so a
 * plain `fontWeight` would be ignored (or faked) by the OS: this picks the
 * family from the weight instead. Use it in place of react-native's Text.
 */
export const FONT = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  extrabold: "Inter_800ExtraBold",
} as const;

export function fontFor(weight: TextStyle["fontWeight"]): string {
  switch (String(weight ?? "400")) {
    case "500":
      return FONT.medium;
    case "600":
      return FONT.semibold;
    case "700":
    case "bold":
      return FONT.bold;
    case "800":
    case "900":
      return FONT.extrabold;
    default:
      return FONT.regular;
  }
}

/** Nested Text only sets a family when it sets a weight, so it keeps its parent's. */
export function Text({ style, nested, ...props }: TextProps & { nested?: boolean }) {
  const { fontWeight, ...flat } = StyleSheet.flatten(style) ?? {};
  const family = nested && fontWeight === undefined ? undefined : fontFor(fontWeight);
  return <RNText {...props} style={[flat, family ? { fontFamily: family } : null]} />;
}
