import { EmbedBuilder, type Client } from "discord.js";
import { config } from "../config.js";
import { findClanByTag, getClanInfo, getPlayersStats } from "../services/wg.js";
import { jsonStore } from "../utils/jsonStore.js";
import { scheduleDaily } from "../utils/scheduler.js";
import { int, pct } from "../utils/format.js";

/**
 * Wargaming only exposes lifetime totals, so weekly numbers come from daily
 * snapshots: this week's activity = today's totals minus the totals 7 days ago.
 * (Clan oil isn't in the public API, so it can't be tracked.)
 */
interface MemberSnapshot {
  nickname: string;
  battles: number;
  wins: number;
  damage: number;
  hidden: boolean;
}
interface Snapshot {
  takenAt: string; // ISO
  clanId: number;
  tag: string;
  members: Record<string, MemberSnapshot>;
}

const MAX_SNAPSHOTS = 120; // ~4 months of dailies
const store = jsonStore<{ snapshots: Snapshot[] }>("clan-snapshots.json", () => ({ snapshots: [] }));

export async function takeSnapshot(tag: string): Promise<Snapshot> {
  const found = await findClanByTag(tag);
  if (!found) throw new Error(`Clan [${tag}] not found`);
  const clan = await getClanInfo(found.clanId);
  if (!clan) throw new Error(`Clan [${tag}] info unavailable`);

  const stats = await getPlayersStats(clan.memberIds, { fresh: true });
  const members: Record<string, MemberSnapshot> = {};
  for (const id of clan.memberIds) {
    const s = stats.get(id);
    if (!s) continue;
    members[id] = {
      nickname: s.nickname,
      battles: s.pvp.battles,
      wins: s.pvp.wins,
      damage: s.pvp.damage_dealt,
      hidden: s.hidden,
    };
  }
  return { takenAt: new Date().toISOString(), clanId: clan.clanId, tag: clan.tag, members };
}

async function saveSnapshot(snap: Snapshot) {
  await store.update((s) => {
    s.snapshots.push(snap);
    s.snapshots = s.snapshots.slice(-MAX_SNAPSHOTS);
  });
}

export interface ActivityReport {
  tag: string;
  from: Date;
  to: Date;
  battles: number;
  wins: number;
  activePlayers: number;
  trackedPlayers: number;
  hiddenPlayers: number;
  perMember: { nickname: string; battles: number; wins: number; damage: number }[];
}

/** Compares `current` with the stored snapshot closest to `days` ago (or the oldest, for "all"). */
export async function buildReport(current: Snapshot, days: number | "all"): Promise<ActivityReport | null> {
  const { snapshots } = await store.read();
  const sameClan = snapshots.filter((s) => s.clanId === current.clanId && s.takenAt < current.takenAt);
  if (sameClan.length === 0) return null;

  let base: Snapshot;
  if (days === "all") {
    base = sameClan[0];
  } else {
    const target = Date.now() - days * 86_400_000;
    // Newest snapshot at or before the target; otherwise the oldest we have.
    base = [...sameClan].reverse().find((s) => Date.parse(s.takenAt) <= target) ?? sameClan[0];
  }

  const perMember: ActivityReport["perMember"] = [];
  let hiddenPlayers = 0;
  for (const [id, now] of Object.entries(current.members)) {
    const then = base.members[id];
    if (now.hidden) {
      hiddenPlayers++;
      continue;
    }
    if (!then || then.hidden) continue; // joined since, or newly unhidden: no baseline yet
    perMember.push({
      nickname: now.nickname,
      battles: Math.max(0, now.battles - then.battles),
      wins: Math.max(0, now.wins - then.wins),
      damage: Math.max(0, now.damage - then.damage),
    });
  }

  return {
    tag: current.tag,
    from: new Date(base.takenAt),
    to: new Date(current.takenAt),
    battles: perMember.reduce((n, m) => n + m.battles, 0),
    wins: perMember.reduce((n, m) => n + m.wins, 0),
    activePlayers: perMember.filter((m) => m.battles > 0).length,
    trackedPlayers: perMember.length,
    hiddenPlayers,
    perMember,
  };
}

export function buildActivityEmbed(r: ActivityReport, title: string): EmbedBuilder {
  const fmtDate = (d: Date) => d.toISOString().slice(0, 10);
  const mostBattles = [...r.perMember]
    .filter((m) => m.battles > 0)
    .sort((a, b) => b.battles - a.battles)
    .slice(0, 10)
    .map((m, i) => `${i + 1}. **${m.nickname}**: ${int(m.battles)} battles, ${pct((m.wins / m.battles) * 100)} WR`);

  const minBattles = 10;
  const bestWr = [...r.perMember]
    .filter((m) => m.battles >= minBattles)
    .sort((a, b) => b.wins / b.battles - a.wins / a.battles)
    .slice(0, 5)
    .map((m, i) => `${i + 1}. **${m.nickname}**: ${pct((m.wins / m.battles) * 100)} (${m.battles} battles)`);

  const embed = new EmbedBuilder()
    .setTitle(`[${r.tag}] ${title}`)
    .setDescription(`${fmtDate(r.from)} → ${fmtDate(r.to)} · Random Battles`)
    .setColor(0x2b6cb0)
    .addFields(
      { name: "Clan Win Rate", value: r.battles ? pct((r.wins / r.battles) * 100) : "n/a", inline: true },
      { name: "Battles", value: int(r.battles), inline: true },
      { name: "Active Players", value: `${r.activePlayers} / ${r.trackedPlayers}`, inline: true },
      { name: "Most Battles", value: mostBattles.join("\n") || "Nobody played. Disgraceful." },
      { name: `Best Win Rate (${minBattles}+ battles)`, value: bestWr.join("\n") || "Nobody qualified." },
    );
  if (r.hiddenPlayers) embed.setFooter({ text: `${r.hiddenPlayers} member(s) with hidden stats not counted` });
  return embed;
}

/** Daily snapshot plus a Monday report, when CLAN_TAG and CLAN_REPORT_CHANNEL_ID are set. */
export function startClanActivity(client: Client) {
  const tag = config.clanTag;
  if (!tag) return;

  scheduleDaily("clan-snapshot", config.clanReportHourUtc, async () => {
    const snap = await takeSnapshot(tag);

    // Monday: post last week's report before saving today's snapshot.
    if (new Date().getUTCDay() === 1 && config.clanReportChannelId) {
      const report = await buildReport(snap, 7);
      if (report) {
        const channel = await client.channels.fetch(config.clanReportChannelId);
        if (channel?.isSendable()) {
          await channel.send({ embeds: [buildActivityEmbed(report, "Weekly Clan Activity")] });
        }
      }
    }
    await saveSnapshot(snap);
  });
}

export async function hasAnySnapshot(): Promise<boolean> {
  return (await store.read()).snapshots.length > 0;
}

export { saveSnapshot };
