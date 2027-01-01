import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const STATE_PATH = fileURLToPath(new URL("../../data/state.json", import.meta.url));

export interface AnnouncerState {
  lastVideoId?: string;
  /** An announced upcoming stream we are waiting on to go live. */
  watchingVideoId?: string;
}

export async function readState(): Promise<AnnouncerState> {
  try {
    const raw = await readFile(STATE_PATH, "utf-8");
    return JSON.parse(raw) as AnnouncerState;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw err;
  }
}

export async function writeState(state: AnnouncerState): Promise<void> {
  await mkdir(dirname(STATE_PATH), { recursive: true });
  await writeFile(STATE_PATH, JSON.stringify(state, null, 2), "utf-8");
}
