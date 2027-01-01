import { SlashCommandBuilder, ChatInputCommandInteraction, MessageFlags } from "discord.js";
import { removeLink } from "../utils/links.js";
import { clearNickname } from "../features/nicknames.js";

export const data = new SlashCommandBuilder()
  .setName("unlink")
  .setDescription("Remove the link between your Discord and World of Warships accounts");

export async function execute(interaction: ChatInputCommandInteraction) {
  const removed = await removeLink(interaction.user.id);
  if (removed) {
    await clearNickname(interaction.client, interaction.user.id, removed).catch((err) =>
      console.error("[unlink] Clearing nickname failed:", err),
    );
  }
  await interaction.reply({
    content: removed
      ? `Unlinked **${removed.nickname}**.`
      : "You don't have a linked account.",
    flags: MessageFlags.Ephemeral,
  });
}
