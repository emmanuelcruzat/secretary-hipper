import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { getPlayerStats, HiddenProfileError, searchPlayer } from "../services/wg.js";
import { derive, int, pct, type DerivedStats } from "../utils/format.js";
import { getLink } from "../utils/links.js";

export const data = new SlashCommandBuilder()
  .setName("compare")
  .setDescription("Compare two players' Random Battles stats side by side")
  .addStringOption((o) => o.setName("player1").setDescription("First player").setRequired(true))
  .addStringOption((o) =>
    o.setName("player2").setDescription("Second player (defaults to your linked account)"),
  );

const ROWS: { label: string; key: keyof DerivedStats; fmt: (n: number) => string }[] = [
  { label: "Battles", key: "battles", fmt: int },
  { label: "Win Rate", key: "winRate", fmt: pct },
  { label: "Avg Damage", key: "avgDamage", fmt: int },
  { label: "Avg XP", key: "avgXp", fmt: int },
  { label: "Avg Frags", key: "avgFrags", fmt: (n) => n.toFixed(2) },
  { label: "Survival", key: "survivalRate", fmt: pct },
];

async function lookup(name: string) {
  const p = await searchPlayer(name);
  if (!p) return { error: `I couldn't find a player named \`${name}\`.` };
  try {
    return { stats: await getPlayerStats(p.account_id) };
  } catch (err) {
    if (err instanceof HiddenProfileError) return { error: `I couldn't read **${p.nickname}**'s stats, because their profile is hidden.` };
    throw err;
  }
}

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply();
  try {
    const name1 = interaction.options.getString("player1", true);
    let name2 = interaction.options.getString("player2");
    if (!name2) {
      const link = await getLink(interaction.user.id);
      if (!link) {
        await interaction.editReply("I can't compare you to anyone without a `player2`. Give me one, or `/link` your account to compare against yourself.");
        return;
      }
      name2 = link.nickname;
    }

    const [a, b] = await Promise.all([lookup(name1), lookup(name2)]);
    if (a.error || b.error) {
      await interaction.editReply([a.error, b.error].filter(Boolean).join("\n"));
      return;
    }

    const da = derive(a.stats!.pvp);
    const db = derive(b.stats!.pvp);
    // ▲ marks the better value (higher is better for every row here).
    const col = (mine: DerivedStats, theirs: DerivedStats) =>
      ROWS.map((r) => `${r.fmt(mine[r.key])}${mine[r.key] > theirs[r.key] ? " ▲" : ""}`).join("\n");

    const embed = new EmbedBuilder()
      .setTitle(`${a.stats!.nickname} vs ${b.stats!.nickname}`)
      .setColor(0x2b6cb0)
      .addFields(
        { name: "​", value: ROWS.map((r) => `**${r.label}**`).join("\n"), inline: true },
        { name: a.stats!.nickname, value: col(da, db), inline: true },
        { name: b.stats!.nickname, value: col(db, da), inline: true },
      )
      .setFooter({ text: "Random Battles (PvP) · Wargaming API" });

    await interaction.editReply({ embeds: [embed] });
  } catch (err) {
    console.error("Error in /compare:", err);
    await interaction.editReply("I couldn't compare those players. Try again in a moment.");
  }
}
