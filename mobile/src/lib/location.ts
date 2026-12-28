import * as Location from "expo-location";

export interface CheckInLocation {
  latitude: number;
  longitude: number;
  accuracyM: number;
}

const TIMEOUT_MS = 10_000;

/** One location reading for check-in, after the phone asks. Undefined when refused, unavailable or slow. */
export async function readLocation(): Promise<CheckInLocation | undefined> {
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) return undefined;
    const reading = await Promise.race([
      // No second Android question about "Location Accuracy": it held up check-in, and declining it lost the location.
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: false }),
      new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), TIMEOUT_MS)),
    ]);
    if (!reading) return undefined;
    const { latitude, longitude, accuracy } = reading.coords;
    return { latitude, longitude, accuracyM: Math.round(accuracy ?? 0) };
  } catch {
    return undefined; // Location is optional: check-in must still work.
  }
}
