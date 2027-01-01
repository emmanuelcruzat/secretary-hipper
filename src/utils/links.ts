import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const LINKS_PATH = fileURLToPath(new URL("../../data/links.json", import.meta.url));

export interface LinkedAccount {
  accountId: number;
  nickname: string;
  /** Clan tag without brackets, or null when not in a clan. */
  clanTag?: string | null;
  /** Server where the user linked; their nickname is managed there. */
  guildId?: string;
  linkedAt: string;
}

type LinksFile = Record<string, LinkedAccount>; // keyed by Discord user ID

async function readLinks(): Promise<LinksFile> {
  try {
    return JSON.parse(await readFile(LINKS_PATH, "utf-8")) as LinksFile;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw err;
  }
}

// Serialize read-modify-write cycles so two /link calls at once can't clobber each other.
let writeQueue: Promise<unknown> = Promise.resolve();

function updateLinks(mutate: (links: LinksFile) => void): Promise<void> {
  const next = writeQueue.then(async () => {
    const links = await readLinks();
    mutate(links);
    await mkdir(dirname(LINKS_PATH), { recursive: true });
    await writeFile(LINKS_PATH, JSON.stringify(links, null, 2), "utf-8");
  });
  writeQueue = next.catch(() => {});
  return next;
}

export async function getLink(discordUserId: string): Promise<LinkedAccount | undefined> {
  return (await readLinks())[discordUserId];
}

export async function getAllLinks(): Promise<LinksFile> {
  return readLinks();
}

export function setLink(discordUserId: string, account: LinkedAccount): Promise<void> {
  return updateLinks((links) => {
    links[discordUserId] = account;
  });
}

/** Merges changes into an existing link; does nothing if the user unlinked meanwhile. */
export function patchLink(discordUserId: string, changes: Partial<LinkedAccount>): Promise<void> {
  return updateLinks((links) => {
    const link = links[discordUserId];
    if (link) links[discordUserId] = { ...link, ...changes };
  });
}

export async function removeLink(discordUserId: string): Promise<LinkedAccount | undefined> {
  let removed: LinkedAccount | undefined;
  await updateLinks((links) => {
    removed = links[discordUserId];
    delete links[discordUserId];
  });
  return removed;
}
