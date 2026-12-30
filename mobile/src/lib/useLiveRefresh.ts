import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";

export const LIVE_REFRESH_MS = 15_000;

/** Runs `task` every 15 seconds while the app is open. A slow run delays the next one instead of piling up. */
export function startLiveRefresh(task: () => Promise<unknown>): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    timer = setTimeout(async () => {
      // A missed refresh is not worth an error message: the next one follows.
      if (AppState.currentState === "active") await task().catch(() => undefined);
      if (!stopped) wait();
    }, LIVE_REFRESH_MS);
  };
  wait();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

/** Keeps the screen up to date while it is the one showing. */
export function useLiveRefresh(task: () => Promise<unknown>) {
  const latest = useRef(task);
  useEffect(() => {
    latest.current = task;
  });
  useFocusEffect(useCallback(() => startLiveRefresh(() => latest.current()), []));
}
