/**
 * Repeat `run` inside the API process (Q-Z3). The next run is scheduled only
 * after the previous one ends, and an error never stops the loop. Jobs claim
 * their rows in the database, so several API processes can run them safely.
 */
export function startLoop(name: string, run: () => Promise<void>, intervalMs: number): () => void {
  let timer: NodeJS.Timeout;
  let stopped = false;
  const tick = async () => {
    try {
      await run();
    } catch (err) {
      console.error(`[${name}] job run failed`, err);
    }
    if (!stopped) timer = setTimeout(tick, intervalMs);
  };
  timer = setTimeout(tick, intervalMs);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
