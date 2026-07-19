import { REST, Routes } from "discord.js";
import { config } from "./config.js";
import { commands } from "./commands/index.js";

const body = commands.map((command) => command.data.toJSON());
const rest = new REST().setToken(config.discordToken);

async function main() {
  const route = config.discordGuildId
    ? Routes.applicationGuildCommands(config.discordClientId, config.discordGuildId)
    : Routes.applicationCommands(config.discordClientId);

  const scope = config.discordGuildId ? `guild ${config.discordGuildId}` : "global";
  console.log(`Registering ${body.length} command(s) to ${scope}...`);

  await rest.put(route, { body });

  console.log("Done.");
}

main().catch((err) => {
  console.error("Failed to register commands:", err);
  process.exit(1);
});
