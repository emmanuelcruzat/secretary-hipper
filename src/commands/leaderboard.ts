import { SlashCommandBuilder, ChatInputCommandInteraction } from "discord.js";
import { buildLeaderboardEmbed, STATS, type LeaderboardStat } from "../features/leaderboard.js";

export const data = new SlashCommandBuilder()
  .setName("leaderboard")
  .setDescription("Rank this server's linked players")
  .addStringOption((o) =>
    o
      .setName("stat")
      .setDescription("What to rank by (default: win rate)")
      .addChoices(...Object.entries(STATS).map(([value, s]) => ({ name: s.label, value }))),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply();
  try {
    const stat = (interaction.options.getString("stat") ?? "winrate") as LeaderboardStat;
    await interaction.editReply({
      embeds: [await buildLeaderboardEmbed(stat)],
      allowedMentions: { parse: [] }, // show @names without pinging anyone
    });
  } catch (err) {
    console.error("Error in /leaderboard:", err);
    await interaction.editReply("Something went wrong building the leaderboard. Try again in a moment.");
  }
}
