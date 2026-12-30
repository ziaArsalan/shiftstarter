export interface CheckInLocation {
  latitude: number;
  longitude: number;
  accuracyM: number;
}

/** Long enough to answer the browser's question; after that check-in goes ahead without a location. */
const GIVE_UP_MS = 20_000;

/** One location reading for check-in, after the browser asks. Undefined when refused, ignored, unavailable or slow. */
export function readLocation(): Promise<CheckInLocation | undefined> {
  if (!("geolocation" in navigator)) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    // The browser's own timeout doesn't run while its permission question is open, so keep our own.
    const timer = setTimeout(() => resolve(undefined), GIVE_UP_MS);
    const finish = (location?: CheckInLocation) => {
      clearTimeout(timer);
      resolve(location);
    };
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        finish({ latitude: coords.latitude, longitude: coords.longitude, accuracyM: Math.round(coords.accuracy) }),
      () => finish(),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    );
  });
}
