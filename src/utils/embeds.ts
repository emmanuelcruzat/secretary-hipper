import { EmbedBuilder } from "discord.js";
import type { WgPlayerStats, WgPvpStats, WgShip, YoutubeVideoDetails } from "../types.js";

function pvpFields(pvp: WgPvpStats) {
  const battles = pvp.battles || 0;
  const winRate = battles ? ((pvp.wins / battles) * 100).toFixed(2) : "0.00";
  const survivalRate = battles ? ((pvp.survived_battles / battles) * 100).toFixed(2) : "0.00";
  const avgDamage = battles ? Math.round(pvp.damage_dealt / battles) : 0;
  const avgXp = battles ? Math.round(pvp.xp / battles) : 0;
  const avgFrags = battles ? (pvp.frags / battles).toFixed(2) : "0.00";

  return [
    { name: "Battles", value: battles.toLocaleString(), inline: true },
    { name: "Win Rate", value: `${winRate}%`, inline: true },
    { name: "Survival Rate", value: `${survivalRate}%`, inline: true },
    { name: "Avg Damage", value: avgDamage.toLocaleString(), inline: true },
    { name: "Avg XP", value: avgXp.toLocaleString(), inline: true },
    { name: "Avg Frags", value: avgFrags, inline: true },
  ];
}

export function buildStatsEmbed(stats: WgPlayerStats): EmbedBuilder {
  return new EmbedBuilder()
    .setTitle(`WoWS Stats: ${stats.nickname}`)
    .setColor(0x2b6cb0)
    .addFields(pvpFields(stats.pvp))
    .setFooter({ text: "Random Battles (PvP) · Wargaming API" })
    .setTimestamp();
}

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
const SHIP_TYPE_LABELS: Record<string, string> = { AirCarrier: "Aircraft Carrier" };

export function formatShipLabel(ship: WgShip): string {
  const tier = ROMAN[ship.tier] ?? String(ship.tier);
  const type = SHIP_TYPE_LABELS[ship.type] ?? ship.type;
  return `Tier ${tier} ${type} · ${ship.nation.replace(/_/g, " ")}`;
}

export function buildShipStatsEmbed(
  nickname: string,
  ship: WgShip,
  pvp: WgPvpStats,
): EmbedBuilder {
  return new EmbedBuilder()
    .setTitle(`${nickname} in ${ship.name}`)
    .setDescription(formatShipLabel(ship))
    .setColor(0x2b6cb0)
    .addFields(pvpFields(pvp))
    .setFooter({ text: "Random Battles (PvP) · Wargaming API" })
    .setTimestamp();
}

export function buildAnnouncementEmbed(video: YoutubeVideoDetails): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(video.title)
    .setURL(`https://www.youtube.com/watch?v=${video.videoId}`)
    .setImage(video.thumbnailUrl)
    .setColor(video.isLive ? 0xe53e3e : video.isUpcoming ? 0xd69e2e : 0x38a169)
    .setAuthor({ name: video.channelTitle })
    .setTimestamp();

  const startsAt = video.scheduledStartTime ? Math.floor(Date.parse(video.scheduledStartTime) / 1000) : null;
  embed.setDescription(
    video.isLive
      ? "Live now on YouTube!"
      : video.isUpcoming
        ? `Coming up${startsAt ? ` <t:${startsAt}:R> (<t:${startsAt}:F>)` : " soon"}!`
        : "New video just uploaded!",
  );

  return embed;
}
