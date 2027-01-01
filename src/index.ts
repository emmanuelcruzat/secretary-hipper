import { Client, Events, GatewayIntentBits, MessageFlags } from "discord.js";
import { config } from "./config.js";
import { commands } from "./commands/index.js";
import { startYoutubeAnnouncer } from "./features/youtubeAnnouncer.js";
import { getAllShips } from "./services/wg.js";
import { startWebServer } from "./features/wgSignIn.js";
import { refreshIfStale, startNicknameSync } from "./features/nicknames.js";
import { startClanActivity } from "./features/clanActivity.js";
import { startWeeklyLeaderboard } from "./features/leaderboard.js";
import { startWw2Daily } from "./features/ww2.js";
import { startPersonality } from "./features/personality.js";
import { startStatus } from "./features/status.js";

if (config.publicUrl) {
  startWebServer(config.port);
} else {
  console.log("[web] PUBLIC_URL not set: web server and /link sign-in disabled.");
}

const intents = [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages];
// Privileged: must also be switched on in the Discord developer portal, or login fails.
if (config.messageContentIntent) intents.push(GatewayIntentBits.MessageContent);

const client = new Client({ intents });

const commandsByName = new Map(
  commands.map((command) => [command.data.name, command]),
);

client.once(Events.ClientReady, (readyClient) => {
  console.log(`Hipper is online as ${readyClient.user.tag}`);
  startStatus(readyClient);

  // Warm the ship list so /ship autocomplete has data right away.
  getAllShips()
    .then((ships) => console.log(`[wg] Loaded ${ships.length} ships.`))
    .catch((err) => console.error("[wg] Failed to preload ship list:", err));

  // Keep "[TAG]Nickname" server nicknames in step with clan changes and renames.
  startNicknameSync(readyClient);

  // Scheduled posts. Each one stays off until its channel/env var is set.
  startClanActivity(readyClient);
  startWeeklyLeaderboard(readyClient);
  startWw2Daily(readyClient);

  if (config.youtube) {
    startYoutubeAnnouncer(client, {
      apiKey: config.youtube.apiKey,
      channelId: config.youtube.channelId,
      announceChannelId: config.youtube.announceChannelId,
      announceRoleId: config.youtube.announceRoleId,
      pollIntervalMs: config.pollIntervalMs,
    });
  } else {
    console.log(
      "[youtube] Announcer disabled (YOUTUBE_* / ANNOUNCE_* vars not set).",
    );
  }
});

startPersonality(client);

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isAutocomplete()) {
    const command = commandsByName.get(interaction.commandName);
    try {
      await command?.autocomplete?.(interaction);
    } catch (err) {
      console.error(`Error autocompleting /${interaction.commandName}:`, err);
    }
    return;
  }

  // Using Hipper at all refreshes your [TAG]Nickname if it's been 15+ minutes.
  refreshIfStale(interaction.client, interaction.user.id).catch((err) =>
    console.error("[nicknames] Activity refresh failed:", err),
  );

  // Buttons are routed by the command name before the first ":" in their custom ID.
  if (interaction.isButton()) {
    const command = commandsByName.get(interaction.customId.split(":")[0]);
    try {
      await command?.handleButton?.(interaction);
    } catch (err) {
      console.error(`Error handling button ${interaction.customId}:`, err);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: "I couldn't do that. Try again.", flags: MessageFlags.Ephemeral }).catch(() => {});
      }
    }
    return;
  }

  if (!interaction.isChatInputCommand()) return;

  const command = commandsByName.get(interaction.commandName);
  if (!command) return;

  try {
    await command.execute(interaction);
  } catch (err) {
    console.error(`Error executing /${interaction.commandName}:`, err);
    const errorMessage = "I couldn't finish that. Something went wrong on my end.";
    if (interaction.replied || interaction.deferred) {
      await interaction.editReply(errorMessage);
    } else {
      await interaction.reply({ content: errorMessage, flags: MessageFlags.Ephemeral });
    }
  }
});

client.login(config.discordToken);
