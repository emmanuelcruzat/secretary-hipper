import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChatInputCommandInteraction,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import { config } from "../config.js";
import { getLoginUrl } from "../services/wg.js";
import { cancelSignIn, createSignIn, shortSignInUrl } from "../features/wgSignIn.js";

export const data = new SlashCommandBuilder()
  .setName("link")
  .setDescription("Sign in with Wargaming to link your World of Warships account");

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!config.publicUrl) {
    await interaction.reply({
      content: "I can't link accounts yet, because my web address isn't set up (PUBLIC_URL is missing).",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const redirectUri = createSignIn(config.publicUrl, interaction);
  try {
    const loginUrl = await getLoginUrl(redirectUri);
    const button = new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setLabel("Sign in with Wargaming")
      .setURL(shortSignInUrl(config.publicUrl, redirectUri, loginUrl));

    await interaction.editReply({
      content:
        "Sign in on Wargaming's site to prove the account is yours. I never see your password.\nThis link works once and expires in 10 minutes.",
      components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button)],
    });
  } catch (err) {
    cancelSignIn(redirectUri);
    console.error("Error in /link:", err);
    // Wargaming's error codes (e.g. INVALID_IP_ADDRESS) are safe to show and make problems easy to spot.
    const reason = err instanceof Error ? err.message : String(err);
    await interaction.editReply(`I couldn't reach Wargaming to start your sign-in (\`${reason}\`). Try again in a moment.`);
  }
}
