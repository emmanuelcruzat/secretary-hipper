import { XMLParser } from "fast-xml-parser";
import type { YoutubeVideoDetails } from "../types.js";

const xmlParser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });

/**
 * Free, no-quota way to detect the latest video on a channel (uploads AND
 * livestreams both show up here as soon as they exist). Used for cheap
 * polling; details are only fetched via the paid API once something changes.
 */
export async function fetchLatestVideoId(channelId: string): Promise<string | null> {
  const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`YouTube RSS feed request failed: ${res.status}`);
  }

  const xml = await res.text();
  const parsed = xmlParser.parse(xml);
  const entries = parsed?.feed?.entry;
  if (!entries) return null;

  const first = Array.isArray(entries) ? entries[0] : entries;
  return first?.["yt:videoId"] ?? null;
}

export async function fetchVideoDetails(
  videoId: string,
  apiKey: string,
): Promise<YoutubeVideoDetails | null> {
  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "snippet,liveStreamingDetails");
  url.searchParams.set("id", videoId);
  url.searchParams.set("key", apiKey);

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`YouTube videos.list request failed: ${res.status}`);
  }

  const body = (await res.json()) as {
    items: Array<{
      snippet: {
        title: string;
        channelTitle: string;
        liveBroadcastContent: "live" | "upcoming" | "none";
        thumbnails: Record<string, { url: string }>;
      };
      liveStreamingDetails?: { scheduledStartTime?: string };
    }>;
  };

  const item = body.items?.[0];
  if (!item) return null;

  const thumbnail =
    item.snippet.thumbnails.maxres ??
    item.snippet.thumbnails.high ??
    item.snippet.thumbnails.medium ??
    item.snippet.thumbnails.default;

  return {
    videoId,
    title: item.snippet.title,
    thumbnailUrl: thumbnail?.url ?? "",
    isLive: item.snippet.liveBroadcastContent === "live",
    isUpcoming: item.snippet.liveBroadcastContent === "upcoming",
    scheduledStartTime: item.liveStreamingDetails?.scheduledStartTime,
    channelTitle: item.snippet.channelTitle,
  };
}
