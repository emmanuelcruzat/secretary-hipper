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
    if (!player) return { ok: false, message: `No player found with nickname \`${nickname}\`.` };
    return { ok: true, accountId: player.account_id, nickname: player.nickname };
  }

  const link = await getLink(interaction.user.id);
  if (!link) {
    return {
      ok: false,
      message:
        "You haven't linked a WoWS account yet. Use `/link` to sign in with Wargaming, or pass a `player` name.",
    };
  }
  return { ok: true, accountId: link.accountId, nickname: link.nickname };
}
