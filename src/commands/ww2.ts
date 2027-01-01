import { SlashCommandBuilder, ChatInputCommandInteraction, MessageFlags } from "discord.js";
import {
  buildDispatchEmbed,
  buildWarOverEmbed,
  currentWarDate,
  formatWarDate,
  getDispatches,
  isDuringWar,
  isWarOver,
} from "../features/ww2.js";

export const data = new SlashCommandBuilder()
  .setName("ww2")
  .setDescription("Today's war briefing, or an earlier one (only you can see it)")
  .addStringOption((o) =>
    o.setName("date").setDescription("An earlier war date, like 1939-09-03 (default: today's war date)"),
  );

// Every reply is private, so lookups don't clutter channels.
const PRIVATE = MessageFlags.Ephemeral;

export async function execute(interaction: ChatInputCommandInteraction) {
  const input = interaction.options.getString("date");
  const today = currentWarDate();
  let warDate = today;

  if (input) {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(input.trim());
    const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (!d || d.getUTCMonth() !== +m![2] - 1 || !isDuringWar(d)) {
      await interaction.reply({
        content: "I couldn't find a briefing for that. Give me a date during the war, like `1939-09-03`.",
        flags: PRIVATE,
      });
      return;
    }
    // No peeking ahead: only days Hipper has already reached.
    if (d.getTime() > today.getTime()) {
      await interaction.reply({
        content: `That briefing hasn't reached my desk yet. Today is **${formatWarDate(today)}**. Be patient.`,
        flags: PRIVATE,
      });
      return;
    }
    warDate = d;
  } else if (isWarOver(today)) {
    await interaction.reply({ embeds: [buildWarOverEmbed()], flags: PRIVATE });
    return;
  }

  await interaction.deferReply({ flags: PRIVATE });
  try {
    const dispatches = await getDispatches(warDate);
    await interaction.editReply({ embeds: [buildDispatchEmbed(warDate, dispatches)] });
  } catch (err) {
    console.error(`Error in /ww2 (${formatWarDate(warDate)}):`, err);
    await interaction.editReply("I couldn't get today's reports. The wire's down, so try again in a moment.");
  }
}
