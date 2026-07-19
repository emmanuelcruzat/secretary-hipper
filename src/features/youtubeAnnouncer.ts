import type { Client, TextChannel } from "discord.js";
import { fetchLatestVideoId, fetchVideoDetails } from "../services/youtube.js";
import { readState, writeState } from "../utils/state.js";
import { buildAnnouncementEmbed } from "../utils/embeds.js";

export interface YoutubeAnnouncerConfig {
  apiKey: string;
  channelId: string;
  announceChannelId: string;
  announceRoleId: string;
  pollIntervalMs: number;
}

async function checkOnce(client: Client, cfg: YoutubeAnnouncerConfig, isFirstRun: boolean) {
  const latestId = await fetchLatestVideoId(cfg.channelId);
  if (!latestId) return;

  const state = await readState();

  if (isFirstRun && !state.lastVideoId) {
    console.log(`[youtube] Baseline set to ${latestId}, no announcement.`);
    await writeState({ lastVideoId: latestId });
    return;
  }

  if (latestId === state.lastVideoId) return;

  const details = await fetchVideoDetails(latestId, cfg.apiKey);
  if (!details) {
    console.warn(`[youtube] Could not fetch details for ${latestId}, skipping.`);
    return;
  }

  const channel = await client.channels.fetch(cfg.announceChannelId);
  if (!channel?.isTextBased()) {
    console.error(`[youtube] Announce channel ${cfg.announceChannelId} is not a text channel.`);
    return;
  }

  await (channel as TextChannel).send({
    content: `<@&${cfg.announceRoleId}>`,
    embeds: [buildAnnouncementEmbed(details)],
  });

  console.log(`[youtube] Announced ${details.isLive ? "live stream" : "upload"}: ${details.title}`);
  await writeState({ lastVideoId: latestId });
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
