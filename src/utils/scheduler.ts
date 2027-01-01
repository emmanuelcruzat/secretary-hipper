import { jsonStore } from "./jsonStore.js";

// Remembers the last day each job ran, so restarts/redeploys don't double-post.
const store = jsonStore<Record<string, string>>("schedule.json", () => ({}));

const todayUtc = () => new Date().toISOString().slice(0, 10);

/**
 * Runs `job` once a day at `hourUtc` (or once a week when `weekday` is given,
 * 0 = Sunday … 1 = Monday). Checks every minute; if the bot was down at that
 * hour it catches up as soon as it's back the same day.
 */
export function scheduleDaily(
  key: string,
  hourUtc: number,
  job: () => Promise<void>,
  { weekday }: { weekday?: number } = {},
) {
  let running = false;

  const tick = async () => {
    const now = new Date();
    if (running || now.getUTCHours() < hourUtc) return;
    if (weekday !== undefined && now.getUTCDay() !== weekday) return;

    const day = todayUtc();
    if ((await store.read())[key] === day) return;

    running = true;
    try {
      await store.update((s) => {
        s[key] = day;
      });
      await job();
      console.log(`[schedule] Ran ${key}`);
    } catch (err) {
      console.error(`[schedule] ${key} failed:`, err);
    } finally {
      running = false;
    }
  };

  tick();
  setInterval(tick, 60_000);
}
