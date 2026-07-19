import { EmbedBuilder } from "discord.js";
import type { WgPlayerStats, YoutubeVideoDetails } from "../types.js";

export function buildStatsEmbed(stats: WgPlayerStats): EmbedBuilder {
  const { pvp } = stats;
  const battles = pvp.battles || 0;
  const winRate = battles ? ((pvp.wins / battles) * 100).toFixed(2) : "0.00";
  const survivalRate = battles ? ((pvp.survived_battles / battles) * 100).toFixed(2) : "0.00";
  const avgDamage = battles ? Math.round(pvp.damage_dealt / battles) : 0;
  const avgXp = battles ? Math.round(pvp.xp / battles) : 0;
  const avgFrags = battles ? (pvp.frags / battles).toFixed(2) : "0.00";

  return new EmbedBuilder()
    .setTitle(`WoWS Stats: ${stats.nickname}`)
    .setColor(0x2b6cb0)
    .addFields(
      { name: "Battles", value: battles.toLocaleString(), inline: true },
      { name: "Win Rate", value: `${winRate}%`, inline: true },
      { name: "Survival Rate", value: `${survivalRate}%`, inline: true },
      { name: "Avg Damage", value: avgDamage.toLocaleString(), inline: true },
      { name: "Avg XP", value: avgXp.toLocaleString(), inline: true },
      { name: "Avg Frags", value: avgFrags, inline: true },
    )
    .setFooter({ text: "Random Battles (PvP) · Wargaming API" })
    .setTimestamp();
}

export function buildAnnouncementEmbed(video: YoutubeVideoDetails): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(video.title)
    .setURL(`https://www.youtube.com/watch?v=${video.videoId}`)
    .setImage(video.thumbnailUrl)
    .setColor(video.isLive ? 0xe53e3e : 0x38a169)
    .setAuthor({ name: video.channelTitle })
    .setTimestamp();

  embed.setDescription(
    video.isLive
      ? "Live now on YouTube!"
      : "New video just uploaded!",
  );

  return embed;
}
