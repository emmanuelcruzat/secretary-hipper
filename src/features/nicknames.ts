import { DiscordAPIError, type Client } from "discord.js";
import { getClanTags, getNicknames } from "../services/wg.js";
import { getAllLinks, getLink, patchLink, type LinkedAccount } from "../utils/links.js";

const SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000; // background sweep: daily
const ACTIVITY_REFRESH_MS = 15 * 60 * 1000; // per-user refresh when they use Hipper

// When each user was last refreshed (in memory; a restart just means one extra check).
const lastRefreshed = new Map<string, number>();
const DISCORD_NICK_MAX = 32;

/** "[TAG]Nickname", or just "Nickname" without a clan. */
export function formatNickname(nickname: string, clanTag?: string | null): string {
  const full = clanTag ? `[${clanTag}]${nickname}` : nickname;
  return full.slice(0, DISCORD_NICK_MAX);
}

export type NicknameResult =
  | "set"
  | "unchanged"
  | "owner" // Discord never lets bots rename the server owner
  | "no-permission"
  | "not-member"
  | "no-guild";

export async function applyNickname(
  client: Client,
  discordUserId: string,
  link: LinkedAccount,
): Promise<NicknameResult> {
  if (!link.guildId) return "no-guild";
  const guild = await client.guilds.fetch(link.guildId).catch(() => null);
  if (!guild) return "no-guild";

  const member = await guild.members.fetch(discordUserId).catch(() => null);
  if (!member) return "not-member";
  if (member.id === guild.ownerId) return "owner";

  const desired = formatNickname(link.nickname, link.clanTag);
  if (member.nickname === desired) return "unchanged";
  // Bot needs Manage Nicknames, and its highest role must be above the member's.
  if (!member.manageable || !guild.members.me?.permissions.has("ManageNicknames")) {
    return "no-permission";
  }

  try {
    await member.setNickname(desired, "Linked World of Warships account");
    return "set";
  } catch (err) {
    if (err instanceof DiscordAPIError && err.code === 50013) return "no-permission";
    throw err;
  }
}

/** On unlink: clear the nickname, but only if it's still the one Hipper set. */
export async function clearNickname(
  client: Client,
  discordUserId: string,
  link: LinkedAccount,
): Promise<void> {
  if (!link.guildId) return;
  const guild = await client.guilds.fetch(link.guildId).catch(() => null);
  const member = await guild?.members.fetch(discordUserId).catch(() => null);
  if (!guild || !member || !member.manageable) return;
  if (member.nickname !== formatNickname(link.nickname, link.clanTag)) return;
  await member.setNickname(null, "Unlinked World of Warships account").catch(() => {});
}

/** Refreshes every linked player's in-game name and clan tag, then their server nickname. */
export async function syncAllNicknames(client: Client): Promise<void> {
  const links = Object.entries(await getAllLinks());
  if (links.length === 0) return;

  const accountIds = links.map(([, link]) => link.accountId);
  const [nicknames, clanTags] = await Promise.all([getNicknames(accountIds), getClanTags(accountIds)]);

  const counts: Partial<Record<NicknameResult, number>> = {};
  for (const [discordUserId, link] of links) {
    lastRefreshed.set(discordUserId, Date.now());
    const updated: LinkedAccount = {
      ...link,
      nickname: nicknames.get(link.accountId) ?? link.nickname,
      clanTag: clanTags.has(link.accountId) ? clanTags.get(link.accountId) : link.clanTag,
    };
    if (updated.nickname !== link.nickname || updated.clanTag !== link.clanTag) {
      await patchLink(discordUserId, { nickname: updated.nickname, clanTag: updated.clanTag });
    }

    try {
      const result = await applyNickname(client, discordUserId, updated);
      counts[result] = (counts[result] ?? 0) + 1;
    } catch (err) {
      console.error(`[nicknames] Failed for ${discordUserId}:`, err);
    }
  }
  console.log(`[nicknames] Synced ${links.length} linked member(s):`, counts);
}

/**
 * Refreshes one user's name and clan tag if it's been 15+ minutes. Called whenever
 * someone uses a Hipper command, so active members update almost immediately.
 */
export async function refreshIfStale(client: Client, discordUserId: string): Promise<void> {
  const last = lastRefreshed.get(discordUserId) ?? 0;
  if (Date.now() - last < ACTIVITY_REFRESH_MS) return;
  lastRefreshed.set(discordUserId, Date.now());

  const link = await getLink(discordUserId);
  if (!link) return;

  const [nicknames, clanTags] = await Promise.all([
    getNicknames([link.accountId]),
    getClanTags([link.accountId]),
  ]);
  const updated: LinkedAccount = {
    ...link,
    nickname: nicknames.get(link.accountId) ?? link.nickname,
    clanTag: clanTags.has(link.accountId) ? clanTags.get(link.accountId) : link.clanTag,
  };
  if (updated.nickname !== link.nickname || updated.clanTag !== link.clanTag) {
    await patchLink(discordUserId, { nickname: updated.nickname, clanTag: updated.clanTag });
  }
  await applyNickname(client, discordUserId, updated);
}

export function startNicknameSync(client: Client) {
  const run = () =>
    syncAllNicknames(client).catch((err) => console.error("[nicknames] Sync failed:", err));
  run();
  setInterval(run, SYNC_INTERVAL_MS);
}

/** A sentence for the /link reply explaining what happened to the nickname. */
export function describeNicknameResult(result: NicknameResult, desired: string): string {
  switch (result) {
    case "set":
    case "unchanged":
      return `Your server nickname is now \`${desired}\`.`;
    case "owner":
      return "I can't change your nickname: Discord doesn't let bots rename the server owner.";
    case "no-permission":
      return "I couldn't change your nickname. I need the Manage Nicknames permission, and my role has to be above yours.";
    default:
      return "";
  }
}
