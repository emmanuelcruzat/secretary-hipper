import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";

export const data = new SlashCommandBuilder()
  .setName("schedule")
  .setDescription("Upcoming streams, premieres, and server events");

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) {
    await interaction.reply({ content: "I can't check events here. Try this in a server.", ephemeral: true });
    return;
  }
  await interaction.deferReply();
  try {
    const events = [...(await interaction.guild.scheduledEvents.fetch()).values()]
      .filter((e) => (e.scheduledStartTimestamp ?? 0) > Date.now() - 3 * 60 * 60 * 1000)
      .sort((a, b) => (a.scheduledStartTimestamp ?? 0) - (b.scheduledStartTimestamp ?? 0))
      .slice(0, 10);

    const lines = events.map((e) => {
      const t = Math.floor((e.scheduledStartTimestamp ?? 0) / 1000);
      const live = e.isActive() ? "🔴 **LIVE** · " : "";
      return `${live}**[${e.name}](${e.url})**\n<t:${t}:F> (<t:${t}:R>)`;
    });

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle("Upcoming")
          .setDescription(lines.join("\n\n") || "Nothing scheduled. Enjoy the peace and quiet while it lasts.")
          .setColor(0xd69e2e),
      ],
    });
  } catch (err) {
    console.error("Error in /schedule:", err);
    await interaction.editReply("I couldn't get the server's events. Try again in a moment.");
  }
}
