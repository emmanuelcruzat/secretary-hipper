import type {
  AutocompleteInteraction,
  ButtonInteraction,
  ChatInputCommandInteraction,
  RESTPostAPIChatInputApplicationCommandsJSONBody,
} from "discord.js";
import * as stats from "./stats.js";
import * as ship from "./ship.js";
import * as shipinfo from "./shipinfo.js";
import * as compare from "./compare.js";
import * as clan from "./clan.js";
import * as leaderboard from "./leaderboard.js";
import * as link from "./link.js";
import * as unlink from "./unlink.js";
import * as latest from "./latest.js";
import * as notify from "./notify.js";
import * as schedule from "./schedule.js";
import * as suggest from "./suggest.js";
import * as submit from "./submit.js";
import * as divsearch from "./divsearch.js";
import * as ww2 from "./ww2.js";

export interface Command {
  data: { name: string; toJSON(): RESTPostAPIChatInputApplicationCommandsJSONBody };
  execute: (interaction: ChatInputCommandInteraction) => Promise<void>;
  autocomplete?: (interaction: AutocompleteInteraction) => Promise<void>;
  /** Handles buttons whose custom ID starts with "<command name>:". */
  handleButton?: (interaction: ButtonInteraction) => Promise<void>;
}

export const commands: Command[] = [
  stats, ship, shipinfo, compare, clan, leaderboard,
  link, unlink,
  latest, notify, schedule, suggest, submit,
  divsearch, ww2,
];
