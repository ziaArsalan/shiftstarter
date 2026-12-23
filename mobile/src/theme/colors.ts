/**
 * Mobile palette from the approved mockups (docs/BRAND.md, "Mobile app").
 * `navy` is kept as an alias of `ink` so screens the mockups don't cover
 * (employer, sign-up) pick up the new look without edits.
 */
const ink = "#0B0B0F";

export const colors = {
  ink,
  navy: ink,
  surface: "#F5F6F8",
  line: "#E4E6EB",
  muted: "#5B6068",
  blue: "#1D4ED8",
  blueDark: "#1E40AF",
  blueTint: "#E8EEFC",
  azure: "#2E9BFF",
  /** RxRewards and boosts. A fill with dark text, never gold text on white. */
  gold: "#F5B400",
  goldTint: "#FFF6D6",
  goldText: "#6B4E00",
  red: "#D92D20",
  redTint: "#FDECEA",
  white: "#FFFFFF",
  gray: {
    50: "#F5F6F8",
    100: "#F0F1F4",
    200: "#E4E6EB",
    300: "#D1D5DB",
    400: "#8A9099",
    500: "#5B6068",
    600: "#4B5058",
    700: "#33373D",
    800: "#1F2227",
    900: "#0B0B0F",
  },
  success: "#15803D",
  warning: "#F5B400",
  error: "#D92D20",
} as const;
