import type { ChatInputCommandInteraction } from "discord.js";
import { searchPlayer } from "../services/wg.js";
import { getLink } from "./links.js";

export type ResolvedPlayer =
  | { ok: true; accountId: number; nickname: string }
  | { ok: false; message: string };

/**
 * Uses the `player` option if given, otherwise the caller's linked account.
 */
export async function resolvePlayer(
  interaction: ChatInputCommandInteraction,
): Promise<ResolvedPlayer> {
  const nickname = interaction.options.getString("player");

  if (nickname) {
    const player = await searchPlayer(nickname);
    if (!player) return { ok: false, message: `I couldn't find a player named \`${nickname}\`.` };
    return { ok: true, accountId: player.account_id, nickname: player.nickname };
  }

  const link = await getLink(interaction.user.id);
  if (!link) {
    return {
      ok: false,
      message:
        "I couldn't tell who you are, because you haven't linked a WoWS account. Use `/link` to sign in with Wargaming, or give me a `player` name.",
    };
  }
  return { ok: true, accountId: link.accountId, nickname: link.nickname };
}
