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
};
