import { EmbedBuilder, type Client } from "discord.js";
import { config } from "../config.js";
import { getPlayersStats } from "../services/wg.js";
import { getAllLinks } from "../utils/links.js";
import { derive, int, pct, type DerivedStats } from "../utils/format.js";
import { scheduleDaily } from "../utils/scheduler.js";

export const STATS = {
  winrate: { label: "Win Rate", key: "winRate", fmt: pct },
  damage: { label: "Avg Damage", key: "avgDamage", fmt: int },
  frags: { label: "Avg Frags", key: "avgFrags", fmt: (n: number) => n.toFixed(2) },
  battles: { label: "Battles", key: "battles", fmt: int },
} as const satisfies Record<string, { label: string; key: keyof DerivedStats; fmt: (n: number) => string }>;

export type LeaderboardStat = keyof typeof STATS;
export const MIN_BATTLES = 100;

/** Ranks the server's linked members (with public stats) by one stat. */
export async function buildLeaderboardEmbed(stat: LeaderboardStat): Promise<EmbedBuilder> {
  const { label, key, fmt } = STATS[stat];
  const links = Object.entries(await getAllLinks());
  const stats = await getPlayersStats(links.map(([, l]) => l.accountId));

  const rows = links
    .map(([discordId, l]) => ({ discordId, s: stats.get(l.accountId) }))
    .filter((r) => r.s && !r.s.hidden && (stat === "battles" || r.s.pvp.battles >= MIN_BATTLES))
    .map((r) => ({ discordId: r.discordId, nickname: r.s!.nickname, value: derive(r.s!.pvp)[key] }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);

  const medals = ["🥇", "🥈", "🥉"];
  const lines = rows.map(
    (r, i) => `${medals[i] ?? `**${i + 1}.**`} **${r.nickname}** (<@${r.discordId}>): ${fmt(r.value)}`,
  );

  return new EmbedBuilder()
    .setTitle(`Server Leaderboard: ${label}`)
    .setDescription(lines.join("\n") || "Nobody's linked yet. Use `/link` to get on the board.")
    .setColor(0xd69e2e)
    .setFooter({
      text: `Linked members only${stat === "battles" ? "" : ` · ${MIN_BATTLES}+ battles`} · Random Battles`,
    });
}

/** Weekly post on Mondays if LEADERBOARD_CHANNEL_ID is set. */
export function startWeeklyLeaderboard(client: Client) {
  const channelId = config.leaderboardChannelId;
  if (!channelId) return;
  scheduleDaily(
    "weekly-leaderboard",
    config.leaderboardHourUtc,
    async () => {
      const channel = await client.channels.fetch(channelId);
      if (!channel?.isSendable()) throw new Error(`Leaderboard channel ${channelId} isn't a text channel`);
      const embeds = await Promise.all([buildLeaderboardEmbed("winrate"), buildLeaderboardEmbed("damage")]);
      await channel.send({ content: "Weekly standings. Try not to embarrass me.", embeds, allowedMentions: { parse: [] } });
    },
    { weekday: 1 },
  );
}
