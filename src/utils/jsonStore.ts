import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A small JSON file in data/ with serialized read-modify-write updates.
 * On Railway, data/ must be on a volume or these reset on every deploy.
 */
export function jsonStore<T extends object>(fileName: string, empty: () => T) {
  const path = fileURLToPath(new URL(`../../data/${fileName}`, import.meta.url));
  let queue: Promise<unknown> = Promise.resolve();

  async function read(): Promise<T> {
    try {
      return { ...empty(), ...(JSON.parse(await readFile(path, "utf-8")) as T) };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return empty();
      throw err;
    }
  }

  function update<R>(mutate: (data: T) => R): Promise<R> {
    const next = queue.then(async () => {
      const data = await read();
      const result = mutate(data);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, JSON.stringify(data, null, 2), "utf-8");
      return result;
    });
    queue = next.catch(() => {});
    return next;
  }

  return { read, update };
}
