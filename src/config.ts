import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const youtubeVars = {
  youtubeApiKey: process.env.YOUTUBE_API_KEY,
  youtubeChannelId: process.env.YOUTUBE_CHANNEL_ID,
  announceChannelId: process.env.ANNOUNCE_CHANNEL_ID,
  announceRoleId: process.env.ANNOUNCE_ROLE_ID,
};

const youtubeVarsSet = Object.values(youtubeVars).filter(Boolean).length;
if (youtubeVarsSet > 0 && youtubeVarsSet < Object.keys(youtubeVars).length) {
  const missing = Object.entries(youtubeVars)
    .filter(([, v]) => !v)
    .map(([k]) => k);
  throw new Error(
    `YouTube announcer is partially configured. Set all of these, or none: ${missing.join(", ")}`,
  );
}

export const config = {
  discordToken: required("DISCORD_TOKEN"),
  discordClientId: required("DISCORD_CLIENT_ID"),
  discordGuildId: process.env.DISCORD_GUILD_ID || undefined,

  wgApiKey: required("WG_API_KEY"),
  wgRegion: process.env.WG_REGION || "com",

  // Present only when all four YouTube announcer vars are set; otherwise the
  // announcer feature is disabled entirely (see startYoutubeAnnouncer caller).
  youtube:
    youtubeVarsSet === Object.keys(youtubeVars).length
      ? {
          apiKey: youtubeVars.youtubeApiKey!,
          channelId: youtubeVars.youtubeChannelId!,
          announceChannelId: youtubeVars.announceChannelId!,
          announceRoleId: youtubeVars.announceRoleId!,
        }
      : undefined,

  pollIntervalMs: Number(process.env.POLL_INTERVAL_MS) || 90_000,

  // Public base URL of this bot's web server (e.g. https://hipper-production.up.railway.app).
  // Wargaming redirects players here after they sign in. /link is disabled without it.
  publicUrl: process.env.PUBLIC_URL?.replace(/\/+$/, "") || undefined,
  // Railway sets PORT automatically.
  port: Number(process.env.PORT) || 3000,

  // ---- Optional community features: each is off until its channel is set ----

  // Your clan's tag (no brackets). Enables /clan activity and the clan reports below.
  clanTag: process.env.CLAN_TAG || undefined,
  // Where the weekly clan activity report goes (Mondays).
  clanReportChannelId: process.env.CLAN_REPORT_CHANNEL_ID || undefined,
  clanReportHourUtc: hour(process.env.CLAN_REPORT_HOUR_UTC, 13),

  // Daily war dispatches. Hipper's internal war date is WW2_WAR_START on the real
  // day WW2_REAL_START and advances one day per real day.
  ww2ChannelId: process.env.WW2_CHANNEL_ID || undefined,
  ww2HourUtc: hour(process.env.WW2_HOUR_UTC, 13),
  ww2WarStart: isoDate(process.env.WW2_WAR_START, "1939-12-31"),
  ww2RealStart: isoDate(process.env.WW2_REAL_START, "2026-12-31"),

  // /suggest posts here (falls back to the channel it was used in).
  suggestionsChannelId: process.env.SUGGESTIONS_CHANNEL_ID || undefined,
  // /submit posts here. /submit is disabled without it.
  submissionsChannelId: process.env.SUBMISSIONS_CHANNEL_ID || undefined,

  // Weekly server leaderboard post (Mondays) and the hour (UTC) it goes up.
  leaderboardChannelId: process.env.LEADERBOARD_CHANNEL_ID || undefined,
  leaderboardHourUtc: hour(process.env.LEADERBOARD_HOUR_UTC, 17),

  // Role pinged by /divsearch (optional).
  divsearchRoleId: process.env.DIVSEARCH_ROLE_ID || undefined,

  // Lets Hipper react to keywords in normal messages. Requires turning on the
  // "Message Content Intent" in the Discord developer portal first, or login fails.
  messageContentIntent: process.env.ENABLE_MESSAGE_CONTENT === "true",
};

function isoDate(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
    throw new Error(`Expected a date like 1939-12-31, got "${value}"`);
  }
  return value;
}

function hour(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 23 && value !== "" && value !== undefined ? n : fallback;
}
