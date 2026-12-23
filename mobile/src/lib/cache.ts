import AsyncStorage from "@react-native-async-storage/async-storage";
import { api, ApiError } from "./api";

const PREFIX = "ss-cache:";

/**
 * GET with a saved copy for offline reading. Only a failed connection falls
 * back to the copy; a real API error is still thrown. Copies are kept per user
 * and removed on sign out (clearCache), because they hold personal data.
 */
export async function cachedGet<T>(userId: string, path: string): Promise<{ data: T; stale: boolean }> {
  const key = `${PREFIX}${userId}:${path}`;
  try {
    const data = await api<T>(path);
    void AsyncStorage.setItem(key, JSON.stringify(data)).catch(() => undefined);
    return { data, stale: false };
  } catch (err) {
    if (!(err instanceof ApiError) || err.code !== "NETWORK_ERROR") throw err;
    const saved = await AsyncStorage.getItem(key).catch(() => null);
    if (!saved) throw err;
    return { data: JSON.parse(saved) as T, stale: true };
  }
}

export async function clearCache(): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(PREFIX)));
  } catch {
    /* nothing saved, or storage is unavailable */
  }
}
