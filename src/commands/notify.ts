import {
  SlashCommandBuilder,
  MessageFlags,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
} from "discord.js";
import { config } from "../config.js";

export const data = new SlashCommandBuilder()
  .setName("notify")
  .setDescription("Turn upload and stream notifications on or off for yourself");

/** Adds or removes the announcement role. Shared by /notify and the 🔔 button. */
async function toggle(interaction: ChatInputCommandInteraction | ButtonInteraction) {
  const roleId = config.youtube?.announceRoleId;
  if (!roleId || !interaction.guild) {
    await interaction.reply({ content: "Notifications aren't set up on this server.", flags: MessageFlags.Ephemeral });
    return;
  }

  try {
    const member = await interaction.guild.members.fetch(interaction.user.id);
    const hasRole = member.roles.cache.has(roleId);
    if (hasRole) await member.roles.remove(roleId, "Opted out via Hipper");
    else await member.roles.add(roleId, "Opted in via Hipper");

    await interaction.reply({
      content: hasRole
        ? "Notifications off. Don't come crying when you miss a stream."
        : "Notifications on. I'll ping you when something goes up.",
      flags: MessageFlags.Ephemeral,
    });
  } catch (err) {
    console.error("[notify] Toggling role failed:", err);
    await interaction.reply({
      content: "I couldn't change your roles. I need Manage Roles, and my role has to be above the notification role.",
      flags: MessageFlags.Ephemeral,
    });
  }
}

export const execute = toggle;

export async function handleButton(interaction: ButtonInteraction) {
  if (interaction.customId === "notify:toggle") await toggle(interaction);
}
