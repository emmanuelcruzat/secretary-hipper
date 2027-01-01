import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { getShipDetails } from "../services/wg.js";
import { formatShipLabel } from "../utils/embeds.js";
import { int } from "../utils/format.js";
import { autocomplete as shipAutocomplete, resolveShip } from "./ship.js";

export const data = new SlashCommandBuilder()
  .setName("shipinfo")
  .setDescription("Look up a ship's tier, type, and key stats")
  .addStringOption((o) =>
    o.setName("ship").setDescription("Ship name").setRequired(true).setAutocomplete(true),
  );

export const autocomplete = shipAutocomplete;

export async function execute(interaction: ChatInputCommandInteraction) {
  const input = interaction.options.getString("ship", true);
  await interaction.deferReply();

  try {
    const ship = await resolveShip(input);
    if (!ship) {
      await interaction.editReply(`I couldn't find a ship called \`${input}\`.`);
      return;
    }
    const details = await getShipDetails(ship.ship_id);
    const p = details?.default_profile;

    const fields: { name: string; value: string; inline: boolean }[] = [];
    const add = (name: string, value: string | undefined) => {
      if (value) fields.push({ name, value, inline: true });
    };
    add("Health", p?.hull?.health ? int(p.hull.health) : undefined);
    add("Top Speed", p?.mobility?.max_speed ? `${p.mobility.max_speed} kn` : undefined);
    add("Main Battery Range", p?.artillery?.distance ? `${p.artillery.distance} km` : undefined);
    add("Torpedo Range", p?.torpedoes?.distance ? `${p.torpedoes.distance} km` : undefined);
    add("Detectability (sea)", p?.concealment?.detect_distance_by_ship ? `${p.concealment.detect_distance_by_ship} km` : undefined);
    add("Detectability (air)", p?.concealment?.detect_distance_by_plane ? `${p.concealment.detect_distance_by_plane} km` : undefined);
    add(
      "Availability",
      details?.is_premium ? "Premium" : details?.is_special ? "Special" : details?.price_credit ? `${int(details.price_credit)} credits` : undefined,
    );

    const description = details?.description?.trim();
    const embed = new EmbedBuilder()
      .setTitle(ship.name)
      .setDescription(
        [formatShipLabel(ship), description && `*${description.slice(0, 600)}*`].filter(Boolean).join("\n\n"),
      )
      .setColor(0x2b6cb0)
      .addFields(fields)
      .setFooter({ text: "Stock configuration · Wargaming API" });
    const image = details?.images?.small ?? details?.images?.large;
    if (image) embed.setThumbnail(image);

    await interaction.editReply({ embeds: [embed] });
  } catch (err) {
    console.error("Error in /shipinfo:", err);
    await interaction.editReply("I couldn't get that ship's details. Try again in a moment.");
  }
}
