import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
} from "discord.js";
import { getAllShips, getCachedShips, getShipById, getShipStats } from "../services/wg.js";
import { buildShipStatsEmbed, formatShipLabel } from "../utils/embeds.js";
import { resolvePlayer } from "../utils/resolvePlayer.js";
import type { WgShip } from "../types.js";

export const data = new SlashCommandBuilder()
  .setName("ship")
  .setDescription("Look up a player's stats in a specific ship")
  .addStringOption((option) =>
    option
      .setName("ship")
      .setDescription("Ship name")
      .setRequired(true)
      .setAutocomplete(true),
  )
  .addStringOption((option) =>
    option
      .setName("player")
      .setDescription("In-game nickname (defaults to your linked account)")
      .setRequired(false),
  );

/** Lowercase and strip accents so "grosser kurfurst" finds "Großer Kurfürst". */
function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
}

function rankShips(ships: WgShip[], query: string): WgShip[] {
  const q = normalize(query);
  if (!q) return [...ships].sort((a, b) => b.tier - a.tier || a.name.localeCompare(b.name));

  const scored: { ship: WgShip; score: number }[] = [];
  for (const ship of ships) {
    const name = normalize(ship.name);
    let score: number;
    if (name === q) score = 0;
    else if (name.startsWith(q)) score = 1;
    else if (name.split(/[\s-]+/).some((word) => word.startsWith(q))) score = 2;
    else if (name.includes(q)) score = 3;
    else continue;
    scored.push({ ship, score });
  }
  return scored
    .sort((a, b) => a.score - b.score || b.ship.tier - a.ship.tier || a.ship.name.localeCompare(b.ship.name))
    .map((s) => s.ship);
}

export async function autocomplete(interaction: AutocompleteInteraction) {
  const query = interaction.options.getFocused();
  const matches = rankShips(getCachedShips(), query).slice(0, 25);
  await interaction.respond(
    matches.map((ship) => ({
      name: `${ship.name} (${formatShipLabel(ship)})`.slice(0, 100),
      value: String(ship.ship_id),
    })),
  );
}

export async function resolveShip(input: string): Promise<WgShip | undefined> {
  // Picked from autocomplete → value is the ship ID.
  if (/^\d+$/.test(input)) {
    const byId = await getShipById(Number(input));
    if (byId) return byId;
  }
  // Typed by hand → best name match.
  return rankShips(await getAllShips(), input)[0];
}

export async function execute(interaction: ChatInputCommandInteraction) {
  const shipInput = interaction.options.getString("ship", true);
  await interaction.deferReply();

  try {
    const ship = await resolveShip(shipInput);
    if (!ship) {
      await interaction.editReply(`I couldn't find a ship called \`${shipInput}\`.`);
      return;
    }

    const player = await resolvePlayer(interaction);
    if (!player.ok) {
      await interaction.editReply(player.message);
      return;
    }

    const stats = await getShipStats(player.accountId, ship.ship_id);
    if (stats === "hidden") {
      await interaction.editReply(`I couldn't read **${player.nickname}**'s stats, because their profile is hidden.`);
      return;
    }
    if (!stats) {
      await interaction.editReply(
        `**${player.nickname}** hasn't played any Random Battles in **${ship.name}**.`,
      );
      return;
    }

    await interaction.editReply({
      embeds: [buildShipStatsEmbed(player.nickname, ship, stats.pvp)],
    });
  } catch (err) {
    console.error("Error in /ship:", err);
    await interaction.editReply("I couldn't get those ship stats. Try again in a moment.");
  }
}
