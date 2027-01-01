import { ActivityType, Client } from "discord.js";

// Hipper's custom status, shown under her name in the member list.
const STATUS = "Supporting AXS operations.";

export function startStatus(client: Client) {
  client.user?.setPresence({
    status: "online",
    activities: [{ name: "Custom Status", type: ActivityType.Custom, state: STATUS }],
  });
}
