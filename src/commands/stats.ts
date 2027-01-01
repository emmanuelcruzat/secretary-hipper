import { SlashCommandBuilder, ChatInputCommandInteraction } from "discord.js";
import { getPlayerStats, HiddenProfileError } from "../services/wg.js";
import { buildStatsEmbed } from "../utils/embeds.js";
import { resolvePlayer } from "../utils/resolvePlayer.js";

export const data = new SlashCommandBuilder()
  .setName("stats")
  .setDescription("Look up a player's World of Warships stats")
  .addStringOption((option) =>
    option
      .setName("player")
      .setDescription("In-game nickname (defaults to your linked account)")
      .setRequired(false),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply();

  try {
    const player = await resolvePlayer(interaction);
    if (!player.ok) {
      await interaction.editReply(player.message);
      return;
    }

    const stats = await getPlayerStats(player.accountId);
    await interaction.editReply({ embeds: [buildStatsEmbed(stats)] });
  } catch (err) {
    if (err instanceof HiddenProfileError) {
      await interaction.editReply(`**${err.nickname ?? "That player"}** has hidden their stats. Nothing I can do about that.`);
      return;
    }
    console.error("Error in /stats:", err);
    await interaction.editReply("Something went wrong fetching stats. Try again in a moment.");
  }
}
