import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  GuildScheduledEventEntityType,
  GuildScheduledEventPrivacyLevel,
  type Client,
} from "discord.js";
import { fetchLatestVideoId, fetchVideoDetails } from "../services/youtube.js";
import { readState, writeState } from "../utils/state.js";
import { buildAnnouncementEmbed } from "../utils/embeds.js";
import type { YoutubeVideoDetails } from "../types.js";

export interface YoutubeAnnouncerConfig {
  apiKey: string;
  channelId: string;
  announceChannelId: string;
  announceRoleId: string;
  pollIntervalMs: number;
}

/** Button under announcements that toggles the notification role (handled in commands/notify.ts). */
export function notifyButtonRow() {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("notify:toggle")
      .setStyle(ButtonStyle.Secondary)
      .setEmoji("🔔")
      .setLabel("Get / stop notifications"),
  );
}

async function announce(client: Client, cfg: YoutubeAnnouncerConfig, details: YoutubeVideoDetails, ping: boolean) {
  const channel = await client.channels.fetch(cfg.announceChannelId);
  if (!channel?.isSendable()) {
    console.error(`[youtube] Announce channel ${cfg.announceChannelId} is not a text channel.`);
    return;
  }
  await channel.send({
    content: ping ? `<@&${cfg.announceRoleId}>` : undefined,
    embeds: [buildAnnouncementEmbed(details)],
    components: [notifyButtonRow()],
  });
  const kind = details.isLive ? "live stream" : details.isUpcoming ? "upcoming stream" : "upload";
  console.log(`[youtube] Announced ${kind}: ${details.title}`);
}

/** Creates a Discord event for an upcoming premiere/stream so it shows in the server's Events tab. */
async function createDiscordEvent(client: Client, cfg: YoutubeAnnouncerConfig, details: YoutubeVideoDetails) {
  const start = details.scheduledStartTime ? Date.parse(details.scheduledStartTime) : NaN;
  if (!Number.isFinite(start) || start < Date.now() + 60_000) return;

  const channel = await client.channels.fetch(cfg.announceChannelId);
  if (!channel || !("guild" in channel)) return;
  const url = `https://www.youtube.com/watch?v=${details.videoId}`;

  try {
    await channel.guild.scheduledEvents.create({
      name: details.title.slice(0, 100),
      scheduledStartTime: start,
      scheduledEndTime: start + 2 * 60 * 60 * 1000,
      privacyLevel: GuildScheduledEventPrivacyLevel.GuildOnly,
      entityType: GuildScheduledEventEntityType.External,
      entityMetadata: { location: url },
      description: `${details.channelTitle} on YouTube: ${url}`,
    });
    console.log(`[youtube] Created Discord event for ${details.title}`);
  } catch (err) {
    console.warn("[youtube] Couldn't create Discord event (needs the Manage Events permission):", err);
  }
}

async function checkOnce(client: Client, cfg: YoutubeAnnouncerConfig, isFirstRun: boolean) {
  const state = await readState();

  // An upcoming stream we announced earlier: ping once it actually goes live.
  if (state.watchingVideoId) {
    const watched = await fetchVideoDetails(state.watchingVideoId, cfg.apiKey);
    if (!watched || !watched.isUpcoming) {
      if (watched?.isLive) await announce(client, cfg, watched, true);
      await writeState({ ...state, watchingVideoId: undefined });
      state.watchingVideoId = undefined;
    }
  }

  const latestId = await fetchLatestVideoId(cfg.channelId);
  if (!latestId) return;

  if (isFirstRun && !state.lastVideoId) {
    console.log(`[youtube] Baseline set to ${latestId}, no announcement.`);
    await writeState({ ...state, lastVideoId: latestId });
    return;
  }

  if (latestId === state.lastVideoId) return;

  const details = await fetchVideoDetails(latestId, cfg.apiKey);
  if (!details) {
    console.warn(`[youtube] Could not fetch details for ${latestId}, skipping.`);
    return;
  }

  if (details.isUpcoming) {
    // Heads-up without a ping; the ping comes when it goes live.
    await announce(client, cfg, details, false);
    await createDiscordEvent(client, cfg, details);
    await writeState({ ...state, lastVideoId: latestId, watchingVideoId: latestId });
    return;
  }

  await announce(client, cfg, details, true);
  await writeState({ ...state, lastVideoId: latestId });
}

export function startYoutubeAnnouncer(client: Client, cfg: YoutubeAnnouncerConfig): void {
  let isFirstRun = true;

  const run = async () => {
    try {
      await checkOnce(client, cfg, isFirstRun);
    } catch (err) {
      console.error("[youtube] Poll failed:", err);
    } finally {
      isFirstRun = false;
    }
  };

  run();
  setInterval(run, cfg.pollIntervalMs);
}
