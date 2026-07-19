import type { ChatInputCommandInteraction, SlashCommandBuilder } from "discord.js";
import * as stats from "./stats.js";

export interface Command {
  data: SlashCommandBuilder;
  execute: (interaction: ChatInputCommandInteraction) => Promise<void>;
}

export const commands: Command[] = [stats as Command];
