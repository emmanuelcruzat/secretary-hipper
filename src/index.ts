import { Client, Events, GatewayIntentBits } from "discord.js";
import { config } from "./config.js";
import { commands } from "./commands/index.js";
import { startYoutubeAnnouncer } from "./features/youtubeAnnouncer.js";

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages],
});

const commandsByName = new Map(
  commands.map((command) => [command.data.name, command]),
);

client.once(Events.ClientReady, (readyClient) => {
  console.log(`Hipper is online as ${readyClient.user.tag}`);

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

const PING_REPLIES = [
  "Huh?! You stupid, moronic, block-headed idiot! What do you want from me?",
  "What exactly are you trying to accomplish by pinging me? I'm busy!",
  "Pinging me isn't going to make me faster, you know. Idiot...",
];

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot) return;
  if (!client.user || !message.mentions.has(client.user)) return;

  const reply = PING_REPLIES[Math.floor(Math.random() * PING_REPLIES.length)];
  await message.reply(reply);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  const command = commandsByName.get(interaction.commandName);
  if (!command) return;

  try {
    await command.execute(interaction);
  } catch (err) {
    console.error(`Error executing /${interaction.commandName}:`, err);
    const errorMessage = "There was an error running this command.";
    if (interaction.replied || interaction.deferred) {
      await interaction.editReply(errorMessage);
    } else {
      await interaction.reply({ content: errorMessage, ephemeral: true });
    }
  }
});

client.login(config.discordToken);
