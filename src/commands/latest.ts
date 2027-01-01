import { SlashCommandBuilder, ChatInputCommandInteraction } from "discord.js";
import { config } from "../config.js";
import { fetchLatestVideoId, fetchVideoDetails } from "../services/youtube.js";
import { buildAnnouncementEmbed } from "../utils/embeds.js";

export const data = new SlashCommandBuilder()
  .setName("latest")
  .setDescription("Show the channel's newest video");

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!config.youtube) {
    await interaction.reply({ content: "I can't check YouTube, because nobody told me which channel to watch.", ephemeral: true });
    return;
  }
  await interaction.deferReply();
  try {
    const id = await fetchLatestVideoId(config.youtube.channelId);
    const details = id && (await fetchVideoDetails(id, config.youtube.apiKey));
    if (!details) {
      await interaction.editReply("I couldn't find any videos. Did someone delete everything?");
      return;
    }
    const embed = buildAnnouncementEmbed(details);
    if (!details.isLive && !details.isUpcoming) embed.setDescription("Latest upload");
    await interaction.editReply({ embeds: [embed] });
  } catch (err) {
    console.error("Error in /latest:", err);
    await interaction.editReply("I couldn't reach YouTube. Try again in a moment.");
  }
}
