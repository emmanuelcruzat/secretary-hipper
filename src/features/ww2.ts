import { EmbedBuilder, type Client } from "discord.js";
import { config } from "../config.js";
import { scheduleDaily } from "../utils/scheduler.js";

/**
 * War dispatches: Hipper carries an internal war date that advances one day per
 * real day, starting from WW2_WAR_START on WW2_REAL_START. Each day she posts
 * what happened on that exact date, as if the war were happening now.
 *
 * Events come from Wikipedia's month-by-month chronology pages ("December 1939",
 * "January 1940", …), which list events for every day of the war.
 *
 * The clock counts days, not calendar dates, so every war day gets exactly one
 * post. Leap years (1940, 1944 vs. the real years) shift the war date against the
 * real calendar by a day; nothing is skipped or repeated.
 */

const DAY_MS = 86_400_000;
const WAR_BEGAN = Date.UTC(1939, 8, 1); // 1 September 1939: day 1
const WAR_ENDED = Date.UTC(1945, 8, 2); // 2 September 1945: formal surrender

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function parseDate(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}
const utcMidnight = (date: Date) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());

/** The war date Hipper is "living" on the given real day. */
export function currentWarDate(now = new Date()): Date {
  const daysSinceStart = Math.round((utcMidnight(now) - parseDate(config.ww2RealStart)) / DAY_MS);
  return new Date(parseDate(config.ww2WarStart) + Math.max(0, daysSinceStart) * DAY_MS);
}

export const dayOfWar = (warDate: Date) => Math.round((warDate.getTime() - WAR_BEGAN) / DAY_MS) + 1;
export const isWarOver = (warDate: Date) => warDate.getTime() > WAR_ENDED;
export const isDuringWar = (warDate: Date) => warDate.getTime() >= WAR_BEGAN && !isWarOver(warDate);

export function formatWarDate(d: Date): string {
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

// ---- Wikipedia month chronology ----

export interface Dispatch {
  text: string;
  naval: boolean;
}

const NAVAL = /\b(navy|naval|ship|ships|battleship|cruiser|destroyer|carrier|submarines?|u-boats?|u-\d+|warships?|fleet|convoy|sunk|sank|scuttled|torpedo\w*|kriegsmarine|royal navy|hms|uss|ijn|admiral|sea|strait|harbou?r)\b/i;
// Actual fighting on land or in the air (naval actions are caught first by NAVAL).
const COMBAT = /\b(battles?|attack\w*|invade[sd]?|invasion|troops|forces|army|armies|divisions?|regiments?|brigades?|paratroop\w*|bomb\w*|air raids?|aircraft|planes|fighters|bombers|shot down|raf|luftwaffe|offensive|counter-?offensive|front|advance[sd]?|retreat\w*|recaptur\w*|captur\w*|operation \w+|d-day|siege|besieged|casualties|artillery|tanks?|fighting|fought|landings?|landed|evacuat\w*|halted|overran|occupied|occupation|surrender\w*|defeat\w*|victory|guerrillas?|partisans?|massacre\w*|killed|took(?! office)|fell to|withdrew|withdrawal|bridgeheads?|encircl\w*|liberat\w*|escort missions?)\b/i;

// Sports and entertainment news isn't war news; these lines get dropped unless
// they also mention the war itself.
const OFF_TOPIC = /\b(football|baseball|basketball|hockey|boxing|boxer|golf|tennis|cricket|rugby|olympic\w*|world series|stanley cup|kentucky derby|\w+ bowl|heavyweight|championship|sportswriters|nfl|nhl|mlb|home runs?|touchdowns?|batting|pitcher|quarterback|films?|movies?|premiered?|academy awards?|oscars?|broadway|billboard|hit songs?|albums?|singles? chart|comic (book|strip)s?|cartoons?|disney|hollywood|novels?|best ?sellers?|ascap)\b/i;
const WAR_MENTION = /\b(war|wartime|military|soldiers|troops|bomb\w*|air raids?|propaganda|blackout|rationing|nazi\w*|hitler|mussolini|churchill)\b/i;

// Month pages barely change; cache them for the day.
const monthCache = new Map<string, { expires: number; wikitext: string }>();

async function fetchMonthPage(year: number, month: number): Promise<string> {
  const title = `${MONTHS[month - 1]} ${year}`;
  const hit = monthCache.get(title);
  if (hit && hit.expires > Date.now()) return hit.wikitext;

  const url = new URL("https://en.wikipedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "parse",
    page: title,
    prop: "wikitext",
    format: "json",
    formatversion: "2",
  }).toString();
  // Wikipedia rate-limits bursts (429); back off and retry rather than miss a day.
  let res: Response | undefined;
  for (let attempt = 0; attempt < 4; attempt++) {
    res = await fetch(url, { headers: { "User-Agent": "SecretaryHipperDiscordBot/1.0" } });
    if (res.status !== 429 && res.status < 500) break;
    const retryAfter = Number(res.headers.get("retry-after")) || 0;
    await new Promise((r) => setTimeout(r, Math.max(retryAfter * 1000, 2000 * 2 ** attempt)));
  }
  if (!res?.ok) throw new Error(`Wikipedia ${title} failed: ${res?.status}`);
  const body = (await res.json()) as { parse?: { wikitext?: string } };
  const wikitext = body.parse?.wikitext ?? "";
  monthCache.set(title, { expires: Date.now() + DAY_MS, wikitext });
  return wikitext;
}

/** Removes {{templates}}, including nested ones. */
function stripTemplates(s: string): string {
  let prev: string;
  do {
    prev = s;
    s = s.replace(/\{\{[^{}]*\}\}/g, "");
  } while (s !== prev);
  return s;
}

/** Wikitext → plain text. */
export function cleanWikitext(s: string): string {
  return stripTemplates(
    s
      .replace(/<ref[^>]*\/>/gi, "")
      .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, "")
      .replace(/<!--[\s\S]*?-->/g, ""),
  )
    .replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, "")
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, "$1") // [[Target|Text]] → Text
    .replace(/\[\[([^\]]*)\]\]/g, "$1") // [[Text]] → Text
    .replace(/\[https?:\/\/\S+\s([^\]]*)\]/g, "$1") // [url text] → text
    .replace(/'''?/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Events listed for one exact date, in the page's order. Births and deaths are left out. */
export async function getDispatches(warDate: Date): Promise<Dispatch[]> {
  const year = warDate.getUTCFullYear();
  const month = warDate.getUTCMonth() + 1;
  const day = warDate.getUTCDate();
  const monthName = MONTHS[month - 1];

  const wikitext = await fetchMonthPage(year, month);
  // Day headings look like "==[[December 31]], 1939 (Sunday)==" (the link is optional).
  const heading = new RegExp(`^==\\s*\\[?\\[?${monthName} ${day}\\]?\\]?,?\\s*${year}[^=\\n]*==\\s*$`, "m");
  const match = heading.exec(wikitext);
  if (!match) return [];

  const rest = wikitext.slice(match.index + match[0].length);
  const section = rest.slice(0, rest.search(/^==[^=]/m) === -1 ? undefined : rest.search(/^==[^=]/m));

  const dispatches: Dispatch[] = [];
  for (const line of section.split("\n")) {
    if (!/^\*[^*]/.test(line)) continue; // top-level bullets only
    const raw = line.slice(1);
    if (/^\s*'''\s*(Born|Died)\s*:?\s*'''/i.test(raw)) continue;
    const text = cleanWikitext(raw);
    if (text.length < 15) continue;
    if (OFF_TOPIC.test(text) && !WAR_MENTION.test(text)) continue; // sports, films and the like
    dispatches.push({ text, naval: NAVAL.test(text) });
  }
  return dispatches;
}

// ---- Embed ----

// Intro lines, in Hipper's voice as a signals officer reading the day's traffic.
// One per day, rotating in order by war date.
const INTROS = [
  "The Abwehr swears all of this is accurate, but I checked anyway.",
  "You're welcome: B-Dienst had all of this decoded before breakfast.",
  "Read this Seekriegsleitung teletype before someone in Berlin changes their mind.",
  "OKW and OKH disagree again, so here's what actually happened.",
  "Pay attention this time, because these came straight from Naval Group Command West.",
  "OKM stamped every page of this \"urgent\", as if anything around here isn't.",
  "Try to keep up with today's traffic from OKW, Supermarina, and Imperial General Headquarters.",
  "BdU forwarded this overnight, and I've already read it twice, unlike some people.",
  "Comando Supremo's report arrived late again, so I've put it in order for you.",
  "Here are the communiqués from Imperial General Headquarters and the Combined Fleet, decoded and in order.",
  "Kiel sent these over by courier, and naturally I read them first.",
  "Here's today's OKW report with my corrections, since someone has to be accurate around here.",
];
const QUIET = [
  "Nothing from OKW today, but stay alert, because quiet days never last.",
  "Seekriegsleitung reports no significant activity, so don't you dare get comfortable.",
  "The teletypes from OKW and Supermarina are silent today, and I don't trust it.",
  "B-Dienst picked up nothing worth your time today, so enjoy it while it lasts.",
];

/** Trims to whole sentences where possible, so dispatches don't stop mid-word. */
function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "));
  if (lastStop > max * 0.4) return cut.slice(0, lastStop + 1).replace(/;$/, ".");
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

const MAX_DISPATCHES = 6;

// Dispatches are grouped into sections, shown in this order; empty ones are left out.
const SECTIONS = [
  { key: "naval", title: "⚓ Naval Actions" },
  { key: "military", title: "🎖️ Land & Air" },
  { key: "home", title: "🏛️ Politics & Home Front" },
] as const;
type SectionKey = (typeof SECTIONS)[number]["key"];

function sectionOf(d: Dispatch): SectionKey {
  if (d.naval) return "naval";
  if (COMBAT.test(d.text)) return "military";
  return "home";
}

export function buildDispatchEmbed(warDate: Date, dispatches: Dispatch[]): EmbedBuilder {
  // If there are too many, naval news gets the spots first, then combat, then the rest.
  const priority: Record<SectionKey, number> = { naval: 0, military: 1, home: 2 };
  const chosen = dispatches
    .map((d, i) => ({ d, i, section: sectionOf(d) }))
    .sort((a, b) => priority[a.section] - priority[b.section] || a.i - b.i)
    .slice(0, MAX_DISPATCHES);

  const body = SECTIONS.map(({ key, title }) => {
    const items = chosen
      .filter((c) => c.section === key)
      .sort((a, b) => a.i - b.i) // page order within a section
      .map((c) => `• ${shorten(c.d.text, 350)}`);
    return items.length ? `**${title}**\n${items.join("\n\n")}` : "";
  })
    .filter(Boolean)
    .join("\n\n");

  // Stable per date. War dates are before 1970, so their timestamps are negative.
  const seed = Math.abs(Math.round(warDate.getTime() / DAY_MS));
  const intro = chosen.length ? INTROS[seed % INTROS.length] : QUIET[seed % QUIET.length];

  return new EmbedBuilder()
    .setTitle(`📂 Daily Briefing: ${formatWarDate(warDate)}`)
    .setDescription(`-# Day ${dayOfWar(warDate)} of the war\n*${intro}*\n\n${body}`.slice(0, 4096))
    .setColor(0x4a5d23)
    .setFooter({ text: "Source: Wikipedia" });
}

export function buildWarOverEmbed(): EmbedBuilder {
  return new EmbedBuilder()
    .setTitle("📂 Daily Briefing: 2 September 1945")
    .setDescription(
      "Japan has signed the instrument of surrender aboard USS Missouri in Tokyo Bay. The war is over.\n\n*…That's the last dispatch. You can stop refreshing the channel now. I'm not crying, the ink smudged.*",
    )
    .setColor(0x4a5d23);
}

// ---- Daily post ----

export function startWw2Daily(client: Client) {
  if (!config.ww2ChannelId) return;
  const channelId = config.ww2ChannelId;

  scheduleDaily("ww2-daily", config.ww2HourUtc, async () => {
    const warDate = currentWarDate();
    if (isWarOver(warDate)) return; // the final dispatch went out on 2 September 1945

    const channel = await client.channels.fetch(channelId);
    if (!channel?.isSendable()) throw new Error(`WW2 channel ${channelId} isn't a text channel`);

    if (warDate.getTime() === WAR_ENDED) {
      await channel.send({ embeds: [buildWarOverEmbed()] });
      return;
    }
    const dispatches = await getDispatches(warDate);
    await channel.send({ embeds: [buildDispatchEmbed(warDate, dispatches)] });
  });
}
