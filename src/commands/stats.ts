import { SlashCommandBuilder, ChatInputCommandInteraction } from "discord.js";
import { searchPlayer, getPlayerStats } from "../services/wg.js";
import { buildStatsEmbed } from "../utils/embeds.js";

export const data = new SlashCommandBuilder()
  .setName("stats")
  .setDescription("Look up a player's World of Warships stats")
  .addStringOption((option) =>
    option
      .setName("player")
      .setDescription("In-game nickname")
      .setRequired(true),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const nickname = interaction.options.getString("player", true);
  await interaction.deferReply();

  try {
    const player = await searchPlayer(nickname);
    if (!player) {
      await interaction.editReply(`No player found with nickname \`${nickname}\`.`);
      return;
    }

    const stats = await getPlayerStats(player.account_id);
    await interaction.editReply({ embeds: [buildStatsEmbed(stats)] });
  } catch (err) {
    console.error("Error in /stats:", err);
    await interaction.editReply("Something went wrong fetching stats. Try again in a moment.");
  }
}
