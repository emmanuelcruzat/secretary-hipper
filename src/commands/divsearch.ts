import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Message,
} from "discord.js";
import { config } from "../config.js";
import { ROMAN } from "../utils/format.js";

export const data = new SlashCommandBuilder()
  .setName("divsearch")
  .setDescription("Look for people to division with")
  .addStringOption((o) =>
    o
      .setName("mode")
      .setDescription("Game mode")
      .setRequired(true)
      .addChoices(
        ...["Random Battles", "Ranked", "Co-op", "Operations", "Clan Battles", "Brawl", "Event"].map((m) => ({ name: m, value: m })),
      ),
  )
  .addIntegerOption((o) => o.setName("tier").setDescription("Tier (1–11)").setMinValue(1).setMaxValue(11))
  .addStringOption((o) => o.setName("note").setDescription("Anything else (ship types, voice, etc.)").setMaxLength(200));

const DIV_SIZE = 3;
const EXPIRES_MS = 30 * 60 * 1000;

interface Div {
  hostId: string;
  mode: string;
  tier: number | null;
  note: string | null;
  members: string[]; // includes host
  expiresAt: number;
  closed: boolean;
  message?: Message;
}
// In memory: posts only live 30 minutes.
const divs = new Map<string, Div>();

function render(id: string, div: Div) {
  const full = div.members.length >= DIV_SIZE;
  const status = div.closed ? "Closed" : full ? "Full" : `${div.members.length}/${DIV_SIZE}`;
  const embed = new EmbedBuilder()
    .setTitle(`⚓ Division: ${div.mode}${div.tier ? ` · Tier ${ROMAN[div.tier]}` : ""}`)
    .setDescription(
      [
        div.note,
        div.members.map((m, i) => `${i === 0 ? "👑" : "•"} <@${m}>`).join("\n"),
        div.closed ? "" : `Expires <t:${Math.floor(div.expiresAt / 1000)}:R>`,
      ]
        .filter(Boolean)
        .join("\n\n"),
    )
    .setColor(div.closed ? 0x718096 : full ? 0x38a169 : 0x3182ce)
    .setFooter({ text: status });

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`divsearch:join:${id}`).setLabel("Join / Leave").setStyle(ButtonStyle.Primary).setDisabled(div.closed),
    new ButtonBuilder().setCustomId(`divsearch:close:${id}`).setLabel("Close").setStyle(ButtonStyle.Secondary).setDisabled(div.closed),
  );
  return { embeds: [embed], components: [row] };
}

export async function execute(interaction: ChatInputCommandInteraction) {
  const id = interaction.id;
  const div: Div = {
    hostId: interaction.user.id,
    mode: interaction.options.getString("mode", true),
    tier: interaction.options.getInteger("tier"),
    note: interaction.options.getString("note"),
    members: [interaction.user.id],
    expiresAt: Date.now() + EXPIRES_MS,
    closed: false,
  };
  divs.set(id, div);

  const role = config.divsearchRoleId;
  await interaction.reply({
    content: role ? `<@&${role}>` : undefined,
    allowedMentions: { roles: role ? [role] : [] },
    ...render(id, div),
  });
  div.message = await interaction.fetchReply();

  setTimeout(async () => {
    const d = divs.get(id);
    if (!d) return;
    divs.delete(id);
    if (d.closed) return;
    d.closed = true;
    await d.message?.edit(render(id, d)).catch(() => {});
  }, EXPIRES_MS);
}

export async function handleButton(interaction: ButtonInteraction) {
  const [, action, id] = interaction.customId.split(":");
  const div = divs.get(id);
  if (!div || div.closed) {
    await interaction.reply({ content: "I can't do anything with this division post anymore, because it has expired.", flags: MessageFlags.Ephemeral });
    return;
  }
  const user = interaction.user.id;

  if (action === "close") {
    if (user !== div.hostId) {
      await interaction.reply({ content: "I can't let you close this. Only the host can.", flags: MessageFlags.Ephemeral });
      return;
    }
    div.closed = true;
    divs.delete(id);
  } else if (action === "join") {
    if (user === div.hostId) {
      await interaction.reply({ content: "You're the host. Use Close if you're done.", flags: MessageFlags.Ephemeral });
      return;
    }
    if (div.members.includes(user)) {
      div.members = div.members.filter((m) => m !== user);
    } else if (div.members.length >= DIV_SIZE) {
      await interaction.reply({ content: "I couldn't add you, because this division is already full.", flags: MessageFlags.Ephemeral });
      return;
    } else {
      div.members.push(user);
    }
  }

  await interaction.update(render(id, div));
}
