# Secretary Hipper

A Discord bot for my World of Warships community server: player and clan stats, Wargaming account linking with automatic `[TAG]Nickname`s, YouTube announcements, community tools, and daily war dispatches from Hipper's own WWII calendar.

## Contents

- [Commands](#commands)
- [Automatic features](#automatic-features)
- [How it works](#how-it-works)
- [Setup](#setup)
- [Configuration](#configuration)
- [Deploying to Railway](#deploying-to-railway)
- [Testing](#testing)
- [Project structure](#project-structure)
- [Troubleshooting](#troubleshooting)
- [Known limitations](#known-limitations)

---

## Commands

### Stats

All stats are **Random Battles (PvP)** from the Wargaming API. Wherever there's a `player` option, leaving it out uses your linked account (see `/link`).

| Command | What it does |
|---|---|
| `/stats [player]` | Overall stats: battles, win rate, survival rate, average damage, XP, and frags |
| `/ship <ship> [player]` | The same stats for one ship. Ship names autocomplete, and search ignores accents (typing "grosser" finds Großer Kurfürst). |
| `/shipinfo <ship>` | Tier, type, nation, health, top speed, main battery and torpedo range, detectability, and premium/special/credit price, with the ship's picture |
| `/compare <player1> [player2]` | Two players side by side. ▲ marks the better value. `player2` defaults to you. |
| `/leaderboard [stat]` | Ranks this server's linked members by win rate, average damage, average frags, or battles. Needs 100+ battles, except when ranking by battles. Shows @names without pinging anyone. |
| `/clan info <tag>` | Clan name, member count, leader, founding date, description, and a link to the clan's page |
| `/clan activity [period]` | Our clan's win rate, battles, active players, most battles, and best win rate, for **this week** or **all time** (since tracking began). Needs `CLAN_TAG`. |

### Account

| Command | What it does |
|---|---|
| `/link` | Gives you a private **Sign in with Wargaming** button. After you sign in, your Discord account is linked to your WoWS account and your server nickname becomes `[TAG]Nickname`. |
| `/unlink` | Removes the link, and resets your nickname if it's still the one Hipper set. |

### Channel and community

| Command | What it does |
|---|---|
| `/latest` | The YouTube channel's newest video |
| `/notify` | Turns upload and stream pings on or off for you (adds or removes the announcement role). Every announcement also has a 🔔 button that does the same. |
| `/schedule` | Upcoming streams, premieres, and server events, with times shown in each viewer's own time zone |
| `/suggest <idea>` | Posts a video idea with 👍/👎 voting |
| `/submit <link> [note]` | Sends a clip or replay to the submissions channel |
| `/divsearch <mode> [tier] [note]` | A "looking for division" post with **Join/Leave** and **Close** buttons. Holds 3 players, expires after 30 minutes, and can ping a role. |
| `/ww2 [date]` | Today's briefing from Hipper's war clock, or an **earlier** war date like `1939-09-03`. Future dates are refused (no spoilers). Only you see the reply. |

---

## Automatic features

| Feature | When | Needs |
|---|---|---|
| **YouTube announcements** | Polls every 90 s. New uploads and live streams get a post and a role ping. | `YOUTUBE_*`, `ANNOUNCE_*` |
| **Upcoming streams/premieres** | Gets a heads-up post (no ping) and a Discord event in the Events tab, then a ping when it goes live | same as above, plus the Manage Events permission |
| **`[TAG]Nickname` sync** | When a linked member uses any command (if 15+ min old), plus a daily sweep | Manage Nicknames permission |
| **War dispatches**: the day's news from Hipper's internal war date, one war day per real day | Daily at `WW2_HOUR_UTC` (default 13:00 UTC) | `WW2_CHANNEL_ID` |
| **Clan snapshot** | Daily at `CLAN_REPORT_HOUR_UTC` (default 13:00 UTC) | `CLAN_TAG` |
| **Weekly clan activity report** | Mondays at `CLAN_REPORT_HOUR_UTC` | `CLAN_TAG`, `CLAN_REPORT_CHANNEL_ID` |
| **Weekly server leaderboard** | Mondays at `LEADERBOARD_HOUR_UTC` (default 17:00 UTC) | `LEADERBOARD_CHANNEL_ID` |
| **💢 reaction** | Reacts 💢 instead of replying to insults aimed at her ("stupid bot", "Hipper is useless", "shut up", "idiot") and to being called cute. Only for messages that ping her, reply to her, or (with the intent) say "Hipper". | nothing for pings and replies; `ENABLE_MESSAGE_CONTENT=true` for her name in chat |
| **Personality** | Replies when pinged. "Thanks", "good morning" and "good night" get their own answers. | nothing |
| **Keyword reactions** | Sometimes answers "Talking about me behind my back, are we?" or "Yes? Is there a problem?" when someone says "Hipper" in chat. At most once per 30 min per channel, with a 50% chance. | `ENABLE_MESSAGE_CONTENT=true` plus the Message Content Intent |

Scheduled posts remember the day they last ran (`data/schedule.json`), so restarts and redeploys never double-post. If the bot was down at the scheduled hour, the post goes out as soon as it's back the same day.

---

## How it works

### Account linking (`/link`)

Linking uses **Wargaming.net ID sign-in**, so a link proves the player owns the account. Hipper never sees passwords.

1. `/link` creates a random one-time code tied to your Discord account. It expires in 10 minutes.
2. Hipper asks Wargaming for a login URL (`auth/login` with `nofollow=1`). This call runs from the bot's server, because the API key only accepts requests from allowed IPs. The **Sign in with Wargaming** button opens that URL.
3. You sign in on Wargaming's own site.
4. Wargaming sends your browser back to `PUBLIC_URL/auth/wargaming/<code>` with an access token.
5. Hipper **never trusts the `account_id` in that URL**, because anyone could edit it. Instead it calls `auth/prolongate` with the token, and Wargaming replies with the account the token really belongs to.
6. Hipper saves the link, then cancels the token (`auth/logout`), since it was only needed to prove ownership.
7. Hipper looks up your clan tag, sets your nickname, and updates your Discord message to "Linked to **YourName**". The browser page says you can close the tab.

Reused links, cancelled sign-ins, expired codes, and fake tokens all link nothing.

Each link stores your Discord user ID, WoWS **account ID**, nickname, clan tag, and the server you linked in. Account IDs never change, so renaming in-game doesn't break a link.

### Nicknames and refreshes

Linked members get the server nickname `[TAG]Nickname`, or just `Nickname` without a clan. Discord's 32-character limit is respected.

Wargaming has no webhooks, so Hipper can't be told when someone changes clans or renames. It checks in two ways:

- **On activity:** whenever a linked member uses any Hipper command, their name and clan tag are re-checked if it's been 15+ minutes. Someone who just switched clans gets the new tag the next time they use Hipper.
- **Daily sweep:** every linked member is checked once a day (and when the bot starts). This costs one Wargaming API call per 100 members for names, plus one for clan tags.

If nothing changed, Discord isn't touched. Hipper **cannot** rename the server owner (a Discord rule), or anyone whose highest role is above Hipper's.

### Clan activity

Wargaming only gives **lifetime totals**, not "battles this week". So Hipper saves a daily snapshot of every clan member's totals (`data/clan-snapshots.json`, about 4 months kept) and compares:

- **This week** = today's totals − the snapshot from 7 days ago
- **All time** = today's totals − the first snapshot

From those differences it works out clan win rate (wins ÷ battles), total battles, active players (members who played at least one battle), most battles (top 10), and best win rate (top 5, 10+ battles).

Members with hidden stats are left out and counted in the footer. Members who joined since the comparison snapshot have no baseline yet, so they're skipped until the next period.

### War dispatches and the war clock

Hipper lives through World War II day by day. She keeps an **internal war date** that moves forward **one day per real day**:

| Real date | Hipper's war date |
|---|---|
| 31 Dec 2026 (start) | 31 December 1939 (day 122 of the war) |
| 1 Jan 2027 | 1 January 1940 |
| 28 Feb 2027 | 28 February 1940 |
| 1 Mar 2027 | **29 February 1940** |
| 2 Mar 2027 | 1 March 1940 |
| … about 5 years 8 months later | 2 September 1945: surrender, final dispatch |

Each day she posts a **📂 Briefing** for that date for that exact war date, as if it's the day's news:

```
📂 Daily Briefing: 31 December 1939
Day 122 of the war
Read this Seekriegsleitung teletype before someone in Berlin changes their mind.

🏛️ Politics & Home Front
• New Year's Eve observances in Britain, France and Germany were very subdued due to blackout …
• German Propaganda Minister Joseph Goebbels made a radio address reviewing …
• Japan and the Soviet Union signed an accord on fishing rights …
```

**Where the news comes from:** Wikipedia's month-by-month chronology pages ("December 1939", "January 1940", …). They list events for every single day of the war, mostly sourced from newspapers of the time. Hipper takes that day's section, drops births and deaths, and cleans up the wiki formatting.

**What's shown:**
- Dispatches are grouped into sections, in this order (empty sections are left out):
  - **⚓ Naval Actions**: anything involving ships, fleets, submarines, convoys, or the sea
  - **🎖️ Land & Air**: battles, offensives, bombing, troops, landings, captures
  - **🏛️ Politics & Home Front**: everything else (speeches, treaties, rationing, diplomacy)
- Up to 6 dispatches per day. If there are more, naval news gets the spots first, then land and air. Within a section, items keep the page's order.
- Other news is marked 📡. Long reports are trimmed at a sentence boundary.
- Each briefing opens with a note from Hipper referencing Axis military commands: OKW, OKH, OKM, the Seekriegsleitung, B-Dienst, BdU, the Abwehr, Naval Group Command West, Supermarina, Comando Supremo, Imperial General Headquarters, and the Combined Fleet (12 lines, rotating daily). Quiet days get one of 4 "all quiet" lines.
- On a day with no entries she posts a short "all quiet" bulletin, so the daily rhythm never breaks.

**Leap days:** the clock counts days, not calendar dates, so **every day of the war gets exactly one post, in order**. Nothing is skipped or repeated. The war date starts on the same month and day as the real calendar (31 December 2026 is 31 December 1939). Whenever a war year and its matching real year disagree on 29 February (1940 and 1944 are leap years, 2027 and 2031 aren't, and the reverse for 2028 and 2032), the gap between them changes by a day. After war date 29 February 1940 (real 1 March 2027), for example, the war date runs one day behind the real month and day.

**The end:** on war date 2 September 1945, Hipper posts a final dispatch about Japan's surrender aboard USS Missouri, then stops. `/ww2` can still look up any date of the war afterwards. Before then, `/ww2` only shows days the clock has already reached.

To restart or move the clock, set `WW2_WAR_START` (the war date) and `WW2_REAL_START` (the real date it corresponds to).

If Wikipedia is busy (rate limited), Hipper retries with backoff rather than missing the day.

### YouTube

- New videos are detected through the channel's free RSS feed. Details come from the YouTube Data API, using about 1 quota unit per new video.
- Upcoming premieres and streams are watched until they go live, which costs about 1 unit per poll while one is pending.
- Announcement state lives in `data/state.json`. On the very first run, Hipper records the latest video as the starting point and doesn't announce it.

### Caching

Read-only Wargaming lookups (player stats, ship stats, clans) are cached for 5 minutes, so repeated commands don't hit rate limits. The full ship list is downloaded at startup and refreshed daily. Ship details are cached for an hour. Clan snapshots always skip the cache.

---

## Setup

### Requirements

- Node.js 20+
- A Discord application with a bot user ([developer portal](https://discord.com/developers/applications))
- A Wargaming application ID ([developers.wargaming.net](https://developers.wargaming.net/))
- Optional: a YouTube Data API v3 key ([Google Cloud Console](https://console.cloud.google.com/))

### Install and run locally

```sh
npm install
cp .env.example .env    # or create .env yourself; see Configuration
npm run deploy-commands # register slash commands with Discord
npm run dev             # run with auto-restart on file changes
```

When it's running you should see:

```
Hipper is online as Hipper#1234
[wg] Loaded 7xx ships.
```

**Don't run two copies at once.** If the bot is also live on Railway, every command gets answered twice. Stop one while testing.

### Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Run from source with auto-restart (`tsx watch`) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled bot (`node dist/index.js`) |
| `npm run deploy-commands` | Register slash commands with Discord. Run it after adding, removing, or changing a command's name or options. Code-only changes just need a restart. |

### Bot permissions

When inviting Hipper, or in Server Settings → Roles, give her role:

| Permission | Needed for |
|---|---|
| Manage Nicknames | `[TAG]Nickname` |
| Manage Roles | `/notify` and the 🔔 button |
| Manage Events | Discord events for upcoming streams |
| Send Messages, Embed Links, Add Reactions | Posts, embeds, `/suggest` voting |

**Role order matters:** Hipper's role must be **above** the roles of members she renames, and above the announcement role.

---

## Configuration

All configuration is through environment variables (`.env` locally, Variables on Railway). Only the first three are required. Every feature stays off until its variables are set, so a missing optional variable never crashes the bot.

### Required

| Variable | Description |
|---|---|
| `DISCORD_TOKEN` | Bot token |
| `DISCORD_CLIENT_ID` | Application ID |
| `WG_API_KEY` | Wargaming application ID |

### General

| Variable | Default | Description |
|---|---|---|
| `DISCORD_GUILD_ID` | (none) | Register commands to this one server, which is instant. Without it, commands register globally, which can take up to an hour. |
| `WG_REGION` | `com` | `com` (NA), `eu` or `asia` |
| `PUBLIC_URL` | (none) | The bot's public URL, e.g. `https://hipper-production.up.railway.app`. **Required for `/link`.** |
| `PORT` | `3000` | Web server port. Railway sets it automatically. |

### YouTube (set all four, or none)

| Variable | Description |
|---|---|
| `YOUTUBE_API_KEY` | YouTube Data API v3 key |
| `YOUTUBE_CHANNEL_ID` | Channel to watch. Use the `UC…` ID, not the @handle. |
| `ANNOUNCE_CHANNEL_ID` | Where announcements go |
| `ANNOUNCE_ROLE_ID` | Role pinged by announcements and toggled by `/notify` |
| `POLL_INTERVAL_MS` | Optional polling interval (default `90000`) |

### Clan

| Variable | Default | Description |
|---|---|---|
| `CLAN_TAG` | (none) | Your clan's tag without brackets, e.g. `HIPR`. Enables `/clan activity` and daily snapshots. |
| `CLAN_REPORT_CHANNEL_ID` | (none) | Where the weekly clan activity report goes |
| `CLAN_REPORT_HOUR_UTC` | `13` | Hour (0–23, UTC) for the daily snapshot and Monday report |

### Posts and community

| Variable | Default | Description |
|---|---|---|
| `WW2_CHANNEL_ID` | (none) | Channel for the daily war dispatches |
| `WW2_HOUR_UTC` | `13` | Hour (UTC) of the war dispatches |
| `WW2_WAR_START` | `1939-12-31` | War date the clock starts on |
| `WW2_REAL_START` | `2026-12-31` | Real date that matches `WW2_WAR_START`. The war date advances one day per real day from here. |
| `LEADERBOARD_CHANNEL_ID` | (none) | Channel for the weekly leaderboard |
| `LEADERBOARD_HOUR_UTC` | `17` | Hour (UTC) of the Monday leaderboard |
| `SUGGESTIONS_CHANNEL_ID` | (none) | Where `/suggest` posts. Without it, posts go in the channel where the command was used. |
| `SUBMISSIONS_CHANNEL_ID` | (none) | Where `/submit` posts. `/submit` is disabled without it. |
| `DIVSEARCH_ROLE_ID` | (none) | Role pinged by `/divsearch` |
| `ENABLE_MESSAGE_CONTENT` | `false` | `true` enables keyword reactions. **First** turn on *Message Content Intent* under Bot in the Discord developer portal, or the bot can't log in. |

### Example `.env`

```env
DISCORD_TOKEN=...
DISCORD_CLIENT_ID=...
DISCORD_GUILD_ID=...
WG_API_KEY=...
WG_REGION=com
PUBLIC_URL=https://hipper-production.up.railway.app

YOUTUBE_API_KEY=...
YOUTUBE_CHANNEL_ID=UC...
ANNOUNCE_CHANNEL_ID=...
ANNOUNCE_ROLE_ID=...

CLAN_TAG=HIPR
CLAN_REPORT_CHANNEL_ID=...
WW2_CHANNEL_ID=...
LEADERBOARD_CHANNEL_ID=...
SUBMISSIONS_CHANNEL_ID=...
```

---

## Deploying to Railway

The bot deploys automatically from this GitHub repo through Railway's GitHub integration. **Pushing to `master` deploys to the live bot.**

One-time setup:

1. **Volume:** right-click the service → *Attach Volume* and set the mount path to **`/app/data`**. Without it, links, clan snapshots, and announcer state are wiped on every deploy.
2. **Domain:** Settings → Networking → *Generate Domain*.
3. **Variables:** add `PUBLIC_URL` (the domain from step 2, with `https://`) and any optional variables you want.
4. **Wargaming IP allowlist:** if your Wargaming app is a *Server* app, Railway's outbound IP must be on its allowed list.

After a deploy that adds or changes commands, register them once from any machine:

```sh
npm run deploy-commands
```

This only talks to Discord, so Wargaming's IP restriction doesn't matter here.

To roll back a bad deploy: Railway → Deployments → pick the previous one → *Redeploy*.

---

## Testing

After deploying, try these in Discord:

| Try | Expect |
|---|---|
| `/link` → sign in | Your message changes to "Linked to **YourName**", and your nickname becomes `[TAG]YourName` |
| `/stats` | Your own stats |
| `/stats player:<someone hidden>` | "… has hidden their stats" |
| `/ship`, then type `yama` | Autocomplete lists Yamato, Yamagiri, … |
| `/ship ship:Yamato` | Your Yamato stats, or "hasn't played any Random Battles in Yamato" |
| `/shipinfo ship:Yamato` | Ship card with picture and stats |
| `/compare player1:<friend>` | Friend vs you, with ▲ on the better values |
| `/leaderboard` | Linked members ranked by win rate |
| `/clan info tag:<tag>` | Clan overview |
| `/clan activity` | On day one: "I only started tracking today…". After that: the report. |
| `/notify` (twice) | Role added, then removed |
| `/divsearch mode:Random Battles` | Post with Join/Leave and Close buttons |
| `/ww2` | Private briefing for today's war date |
| `/ww2 date:1939-09-03` | Private briefing for an earlier date |
| `/ww2 date:1944-06-06` (while the war clock is earlier) | "That briefing hasn't reached my desk yet…" |
| `/unlink` | Link removed and nickname reset |
| `@Hipper thanks` | A grudging "you're welcome" |

---

## Project structure

```
src/
  index.ts                  Startup, event routing (commands, autocomplete, buttons)
  config.ts                 Environment variables
  deploy-commands.ts        Registers slash commands with Discord
  types.ts                  Shared types
  commands/                 One file per slash command
    index.ts                Command list; buttons route by "<command>:" custom-ID prefix
    stats, ship, shipinfo, compare, leaderboard, clan,
    link, unlink, latest, notify, schedule, suggest, submit, divsearch, ww2
  features/
    wgSignIn.ts             Web server and Wargaming sign-in callback
    nicknames.ts            [TAG]Nickname formatting, daily sweep, on-activity refresh
    clanActivity.ts         Daily clan snapshots and weekly activity report
    leaderboard.ts          Server leaderboard and weekly post
    ww2.ts                  War clock and daily war dispatches (Wikipedia month chronologies)
    youtubeAnnouncer.ts     Uploads, live streams, upcoming streams, and Discord events
    personality.ts          Ping replies, keyword replies, and 💢 reactions
  services/
    wg.ts                   Wargaming API (stats, ships, clans, auth, caching)
    youtube.ts              YouTube RSS and Data API
  utils/
    links.ts                Discord ↔ WoWS links (data/links.json)
    jsonStore.ts            Small JSON files with safe concurrent writes
    scheduler.ts            Daily/weekly jobs that never double-post
    resolvePlayer.ts        "player option or your linked account"
    embeds.ts, format.ts    Embed builders and number formatting
    state.ts                YouTube announcer state
```

### Data files (`data/`, gitignored)

| File | Contents |
|---|---|
| `links.json` | Discord user → WoWS account, nickname, clan tag, server |
| `clan-snapshots.json` | Daily clan member totals (about 4 months) |
| `schedule.json` | Last run date of each scheduled job |
| `state.json` | Last announced video and any upcoming stream being watched |

---

## Troubleshooting

| Problem | Cause and fix |
|---|---|
| `INVALID_IP_ADDRESS` from Wargaming | Your Wargaming app only accepts allowed IPs. Add the machine's public IP (`curl https://api.ipify.org`) in the Wargaming developer room, keeping the existing ones. Changes can take a while to apply. |
| `/link` says "I can't link accounts yet" | `PUBLIC_URL` isn't set |
| Linked, but nickname didn't change | Hipper needs Manage Nicknames, and her role must be above yours. She can never rename the server owner. |
| `/notify` says it can't change roles | Hipper needs Manage Roles, and her role must be above the announcement role |
| No Discord event for an upcoming stream | Hipper needs Manage Events |
| Commands don't show up | Run `npm run deploy-commands`, then press Ctrl+R in Discord. Without `DISCORD_GUILD_ID`, global commands can take up to an hour. |
| Every command answers twice | Two copies are running (e.g. local and Railway). Stop one. |
| Links or snapshots vanish after a deploy | No Railway volume at `/app/data` |
| Bot can't log in after setting `ENABLE_MESSAGE_CONTENT` | Turn on *Message Content Intent* in the developer portal, or set it back to `false` |
| `/clan activity` says it only started tracking | Snapshots start the first day after `CLAN_TAG` is set. Weekly numbers fill in over the next 7 days. |

---

## Known limitations

- **Clan oil can't be tracked.** Wargaming only shows oil to logged-in members of that clan, and it isn't in the public API.
- **Clan activity starts when tracking starts.** There's no history from before the first snapshot.
- **War dispatches depend on Wikipedia's month pages.** Quiet days get an "all quiet" bulletin. Entries are written in past tense, like newspaper reports.
- **`/divsearch` posts live in memory.** A restart within their 30 minutes leaves the buttons saying "expired".
- **Nickname changes aren't instant.** They wait for the member's next command or the daily sweep, so someone who never uses Hipper can take up to a day to update.
