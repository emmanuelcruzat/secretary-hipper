import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { config } from "../config.js";
import { findClanByTag, getClanInfo } from "../services/wg.js";
import { buildActivityEmbed, buildReport, takeSnapshot } from "../features/clanActivity.js";

export const data = new SlashCommandBuilder()
  .setName("clan")
  .setDescription("Clan info and activity")
  .addSubcommand((s) =>
    s
      .setName("info")
      .setDescription("Look up a clan by tag")
      .addStringOption((o) => o.setName("tag").setDescription("Clan tag, e.g. KSD").setRequired(true)),
  )
  .addSubcommand((s) =>
    s
      .setName("activity")
      .setDescription("Our clan's win rate, battles, and most active players")
      .addStringOption((o) =>
        o
          .setName("period")
          .setDescription("Time range")
          .addChoices({ name: "This week", value: "week" }, { name: "All time (since tracking began)", value: "all" }),
      ),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply();
  try {
    if (interaction.options.getSubcommand() === "info") return await info(interaction);
    return await activity(interaction);
  } catch (err) {
    console.error("Error in /clan:", err);
    await interaction.editReply("I couldn't get the clan data from Wargaming. Try again in a moment.");
  }
}

async function info(interaction: ChatInputCommandInteraction) {
  const tag = interaction.options.getString("tag", true).replace(/[[\]]/g, "").trim();
  const found = await findClanByTag(tag);
  const clan = found && (await getClanInfo(found.clanId));
  if (!clan) {
    await interaction.editReply(`I couldn't find a clan with the tag \`[${tag}]\`.`);
    return;
  }

  const site = config.wgRegion === "com" ? "com" : config.wgRegion;
  const embed = new EmbedBuilder()
    .setTitle(`[${clan.tag}] ${clan.name}`)
    .setURL(`https://clans.worldofwarships.${site}/clan-profile/${clan.clanId}`)
    .setDescription(clan.description ? clan.description.slice(0, 1000) : null)
    .setColor(0x2b6cb0)
    .addFields(
      { name: "Members", value: String(clan.membersCount), inline: true },
      { name: "Leader", value: clan.leaderName || "Unknown", inline: true },
      { name: "Founded", value: `<t:${clan.createdAt}:D>`, inline: true },
    );
  await interaction.editReply({ embeds: [embed] });
}

async function activity(interaction: ChatInputCommandInteraction) {
  if (!config.clanTag) {
    await interaction.editReply("I can't track the clan yet, because nobody told me which one it is (CLAN_TAG is missing).");
    return;
  }
  const period = (interaction.options.getString("period") ?? "week") as "week" | "all";
  const current = await takeSnapshot(config.clanTag);
  const report = await buildReport(current, period === "week" ? 7 : "all");
  if (!report) {
    await interaction.editReply(
      "I only started tracking today. Wargaming only gives lifetime totals, so check back tomorrow and I'll have a day to compare against.",
    );
    return;
  }
  await interaction.editReply({
    embeds: [buildActivityEmbed(report, period === "week" ? "Clan Activity: Last 7 Days" : "Clan Activity: All Time")],
  });
}
