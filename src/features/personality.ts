import type { Client, Message } from "discord.js";
import { config } from "../config.js";

const pick = <T>(arr: readonly T[]) => arr[Math.floor(Math.random() * arr.length)];

const PING_REPLIES = [
  "Huh?! You stupid, moronic, block-headed idiot! What do you want from me?",
  "What exactly are you trying to accomplish by pinging me? I'm busy!",
  "Pinging me isn't going to make me faster, you know. Idiot...",
];

const THANKS_REPLIES = [
  "W-well, of course it worked. I did it, didn't I?",
  "Don't thank me. Just try not to break anything else.",
  "Hmph. You're welcome, I suppose.",
];

const MORNING_REPLIES = ["Good morning. You're late.", "Morning. Did you at least do your dailies?"];
const NIGHT_REPLIES = ["Good night. Don't you dare queue \"one more battle\".", "Sleep well. I'll be here, working, as usual."];

// Keyword reactions in normal chat (only with ENABLE_MESSAGE_CONTENT=true).
const KEYWORDS: { match: RegExp; replies: string[] }[] = [
  {
    match: /\bhipper\b/i,
    replies: ["Talking about me behind my back, are we?", "Yes? Is there a problem?"],
  },
];

// Text that gets a 💢 reaction instead of a reply. Only checked in messages aimed at
// her (a ping, a reply to her, or her name in chat), so other bots' insults don't count.
const ANGER_EMOJI = "💢";
const ANGER_TRIGGERS: RegExp[] = [
  /\b(bad|dumb|stupid|useless|trash|garbage|worst)\s+bot\b/i,
  /\bhipper\s+(is\s+)?(bad|dumb|stupid|useless|trash|garbage|the\s+worst|annoying|mid)\b/i,
  /\b(shut\s+up|stfu)\b/i,
  /\b(idiot|moron|baka)\b/i,
  /\b(cute|adorable|kawaii)\b/i, // tsundere: compliments make her angrier
];

const KEYWORD_COOLDOWN_MS = 30 * 60 * 1000; // per channel, so she doesn't get spammy
const KEYWORD_CHANCE = 0.5;
const lastKeywordReply = new Map<string, number>();

function replyForMention(content: string): string {
  if (/\b(thanks|thank\s*you|thx|ty)\b/i.test(content)) return pick(THANKS_REPLIES);
  if (/\b(good\s*morning|gm)\b/i.test(content)) return pick(MORNING_REPLIES);
  if (/\b(good\s*night|gn|night)\b/i.test(content)) return pick(NIGHT_REPLIES);
  return pick(PING_REPLIES);
}

export function startPersonality(client: Client) {
  client.on("messageCreate", async (message: Message) => {
    if (message.author.bot || !client.user) return;

    try {
      // Mentions (and replies to her) always include message text, even without the
      // Message Content intent.
      const mentioned = message.mentions.has(client.user, { ignoreEveryone: true, ignoreRoles: true });
      const saysName = config.messageContentIntent && /\bhipper\b/i.test(message.content);

      if ((mentioned || saysName) && ANGER_TRIGGERS.some((t) => t.test(message.content))) {
        await message.react(ANGER_EMOJI);
        return;
      }

      if (mentioned) {
        await message.reply(replyForMention(message.content));
        return;
      }

      if (!config.messageContentIntent || !message.content) return;
      const hit = KEYWORDS.find((k) => k.match.test(message.content));
      if (!hit) return;

      const last = lastKeywordReply.get(message.channelId) ?? 0;
      if (Date.now() - last < KEYWORD_COOLDOWN_MS || Math.random() > KEYWORD_CHANCE) return;
      lastKeywordReply.set(message.channelId, Date.now());
      await message.reply({ content: pick(hit.replies), allowedMentions: { repliedUser: false } });
    } catch (err) {
      console.error("[personality] Reply failed:", err);
    }
  });
}
