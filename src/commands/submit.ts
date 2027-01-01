import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder, MessageFlags } from "discord.js";
import { config } from "../config.js";

export const data = new SlashCommandBuilder()
  .setName("submit")
  .setDescription("Submit a replay or clip of your best play to be featured")
  .addStringOption((o) =>
    o.setName("link").setDescription("Link to the clip or replay (YouTube, Twitch, Medal, Drive…)").setRequired(true),
  )
  .addStringOption((o) =>
    o.setName("note").setDescription("What happens? Ship, map, why it's great").setMaxLength(500),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!config.submissionsChannelId) {
    await interaction.reply({ content: "Submissions aren't set up on this server.", flags: MessageFlags.Ephemeral });
    return;
  }

  const link = interaction.options.getString("link", true).trim();
  const note = interaction.options.getString("note");
  let url: URL;
  try {
    url = new URL(link);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error();
  } catch {
    await interaction.reply({ content: "I couldn't read that as a link. Paste the full URL, starting with https://", flags: MessageFlags.Ephemeral });
    return;
  }

  try {
    const channel = await interaction.client.channels.fetch(config.submissionsChannelId);
    if (!channel?.isSendable()) throw new Error("Submissions channel isn't a text channel");
    await channel.send({
      content: url.toString(), // outside the embed so Discord shows a video preview
      embeds: [
        new EmbedBuilder()
          .setAuthor({ name: interaction.user.displayName, iconURL: interaction.user.displayAvatarURL() })
          .setTitle("🎬 New submission")
          .setDescription(`${note ? `${note}\n\n` : ""}From <@${interaction.user.id}>`)
          .setColor(0x3182ce)
          .setTimestamp(),
      ],
      allowedMentions: { parse: [] },
    });
    await interaction.reply({ content: "Submitted! If it's good, maybe it'll make a video. Maybe.", flags: MessageFlags.Ephemeral });
  } catch (err) {
    console.error("Error in /submit:", err);
    await interaction.reply({ content: "I couldn't send your submission. Try again in a moment.", flags: MessageFlags.Ephemeral });
  }
}
