import { StyleSheet, Text as RNText, useWindowDimensions, type TextProps, type TextStyle } from "react-native";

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

/**
 * How far the phone's text size setting may enlarge text. Body text grows most;
 * headings are already large, and break mid-word on small phones beyond this.
 */
function growthLimit(size: number): number {
  if (size >= 22) return 1.2;
  return size >= 17 ? 1.35 : 1.6;
}

/** True when the phone's text size is well above normal, so side-by-side content should stack. */
export function useLargeText(): boolean {
  return useWindowDimensions().fontScale >= 1.3;
}

/**
 * Nested Text only sets a family when it sets a weight, so it keeps its parent's.
 * `fixed` is for text inside a box that can't grow, such as initials in a circle.
 */
export function Text({ style, nested, fixed, ...props }: TextProps & { nested?: boolean; fixed?: boolean }) {
  const { fontWeight, ...flat } = StyleSheet.flatten(style) ?? {};
  const family = nested && fontWeight === undefined ? undefined : fontFor(fontWeight);
  const limit = fixed ? 1.15 : nested && flat.fontSize === undefined ? undefined : growthLimit(flat.fontSize ?? 14);
  return <RNText maxFontSizeMultiplier={limit} {...props} style={[flat, family ? { fontFamily: family } : null]} />;
}
