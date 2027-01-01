import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder, MessageFlags } from "discord.js";
import { config } from "../config.js";

export const data = new SlashCommandBuilder()
  .setName("suggest")
  .setDescription("Suggest a video idea and let the server vote on it")
  .addStringOption((o) =>
    o.setName("idea").setDescription("Your video idea").setRequired(true).setMaxLength(1000),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const idea = interaction.options.getString("idea", true);
  try {
    const channel = config.suggestionsChannelId
      ? await interaction.client.channels.fetch(config.suggestionsChannelId)
      : interaction.channel;
    if (!channel?.isSendable()) throw new Error("Suggestions channel isn't a text channel");

    const msg = await channel.send({
      embeds: [
        new EmbedBuilder()
          .setAuthor({ name: interaction.user.displayName, iconURL: interaction.user.displayAvatarURL() })
          .setTitle("💡 Video suggestion")
          .setDescription(idea)
          .setColor(0x805ad5)
          .setFooter({ text: "Vote with 👍 / 👎" })
          .setTimestamp(),
      ],
    });
    await msg.react("👍");
    await msg.react("👎");

    await interaction.reply({
      content: channel.id === interaction.channelId ? "Suggestion posted." : `Suggestion posted in <#${channel.id}>.`,
      flags: MessageFlags.Ephemeral,
    });
  } catch (err) {
    console.error("Error in /suggest:", err);
    await interaction.reply({ content: "I couldn't post your suggestion. Try again in a moment.", flags: MessageFlags.Ephemeral });
  }
}
