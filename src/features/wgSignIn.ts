import { createServer, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import type { ChatInputCommandInteraction } from "discord.js";
import { config } from "../config.js";
import { getClanTags, getNickname, revokeAccessToken, verifyAccessToken } from "../services/wg.js";
import { getLink, setLink, type LinkedAccount } from "../utils/links.js";
import { applyNickname, describeNicknameResult, formatNickname } from "./nicknames.js";

const PENDING_TTL_MS = 10 * 60 * 1000;
const CALLBACK_PREFIX = "/auth/wargaming/";
// Short link for the Discord button (buttons allow 512 characters; Wargaming's
// sign-in link is longer), which forwards to Wargaming.
const START_PREFIX = "/auth/start/";

interface PendingSignIn {
  discordUserId: string;
  interaction: ChatInputCommandInteraction;
  expiresAt: number;
  loginUrl?: string;
}

// One-time codes, each tied to the Discord user who ran /link. In memory on
// purpose: they only live 10 minutes, so losing them on restart is fine.
const pending = new Map<string, PendingSignIn>();

function sweepExpired() {
  const now = Date.now();
  for (const [state, entry] of pending) {
    if (entry.expiresAt <= now) pending.delete(state);
  }
}

/** Starts a sign-in for this user and returns the URL Wargaming should send them back to. */
export function createSignIn(publicUrl: string, interaction: ChatInputCommandInteraction): string {
  sweepExpired();
  const state = randomBytes(24).toString("base64url");
  pending.set(state, {
    discordUserId: interaction.user.id,
    interaction,
    expiresAt: Date.now() + PENDING_TTL_MS,
  });
  // The code goes in the path, not the query string, so it can't collide with
  // the parameters Wargaming appends.
  return `${publicUrl}${CALLBACK_PREFIX}${state}`;
}

const stateOf = (redirectUri: string) => redirectUri.slice(redirectUri.lastIndexOf("/") + 1);

/** Stores Wargaming's sign-in link and returns a short link to it for the Discord button. */
export function shortSignInUrl(publicUrl: string, redirectUri: string, loginUrl: string): string {
  const state = stateOf(redirectUri);
  const entry = pending.get(state);
  if (entry) entry.loginUrl = loginUrl;
  return `${publicUrl}${START_PREFIX}${state}`;
}

export function cancelSignIn(redirectUri: string) {
  pending.delete(stateOf(redirectUri));
}

// ---- Web server ----

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function sendPage(res: ServerResponse, status: number, title: string, message: string) {
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  res.end(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Secretary Hipper</title>
<style>
  :root { color-scheme: light dark; --bg: #f4f6fa; --card: #fff; --text: #1a202c; --muted: #4a5568; }
  @media (prefers-color-scheme: dark) { :root { --bg: #1a1d23; --card: #252a33; --text: #edf2f7; --muted: #a0aec0; } }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: var(--bg);
         color: var(--text); font: 16px/1.5 system-ui, sans-serif; padding: 16px; box-sizing: border-box; }
  main { background: var(--card); border-radius: 12px; padding: 32px; max-width: 420px; text-align: center;
         box-shadow: 0 4px 24px rgb(0 0 0 / 0.08); }
  h1 { margin: 0 0 8px; font-size: 1.4rem; }
  p { margin: 0; color: var(--muted); }
</style>
</head>
<body><main><h1>${escapeHtml(title)}</h1><p>${message}</p></main></body>
</html>`);
}

async function handleCallback(res: ServerResponse, url: URL) {
  const state = url.pathname.slice(CALLBACK_PREFIX.length);
  const entry = pending.get(state);
  pending.delete(state); // one use only, whatever happens next

  if (!entry || entry.expiresAt <= Date.now()) {
    sendPage(res, 400, "Link expired", "I couldn't use this sign-in link, because it expired or was already used. Run <code>/link</code> in Discord again.");
    return;
  }

  const q = url.searchParams;
  const accessToken = q.get("access_token");
  if (q.get("status") !== "ok" || !accessToken) {
    sendPage(res, 400, "Sign-in cancelled", "I didn't link anything. Run <code>/link</code> in Discord to try again.");
    await entry.interaction.editReply({ content: "You cancelled the sign-in, so I didn't link anything.", components: [] }).catch(() => {});
    return;
  }

  // Never trust account_id from the URL: ask Wargaming who the token belongs to.
  let verified: { accountId: number; accessToken: string };
  try {
    verified = await verifyAccessToken(accessToken);
  } catch (err) {
    console.warn("[link] Token verification failed:", err);
    sendPage(res, 400, "Couldn't verify sign-in", "I couldn't confirm this sign-in with Wargaming. Run <code>/link</code> in Discord to try again.");
    return;
  }
  await revokeAccessToken(verified.accessToken);

  const nickname = (await getNickname(verified.accountId).catch(() => null)) ?? q.get("nickname") ?? "Unknown";
  const clanTag = (await getClanTags([verified.accountId]).catch(() => null))?.get(verified.accountId) ?? null;
  const previous = await getLink(entry.discordUserId);
  const link: LinkedAccount = {
    accountId: verified.accountId,
    nickname,
    clanTag,
    guildId: entry.interaction.guildId ?? undefined,
    linkedAt: new Date().toISOString(),
  };
  await setLink(entry.discordUserId, link);
  console.log(`[link] Discord ${entry.discordUserId} linked to ${nickname} (${verified.accountId})`);

  const nicknameResult = await applyNickname(entry.interaction.client, entry.discordUserId, link).catch(
    (err) => {
      console.error("[link] Setting nickname failed:", err);
      return null;
    },
  );
  const nicknameLine = nicknameResult
    ? describeNicknameResult(nicknameResult, formatNickname(nickname, clanTag))
    : "";

  const replaced =
    previous && previous.accountId !== verified.accountId ? ` (replaced \`${previous.nickname}\`)` : "";
  await entry.interaction
    .editReply({
      content: [
        `Linked to **${nickname}**${replaced}. Now \`/stats\` and \`/ship\` work without a player name. Don't make me regret this.`,
        nicknameLine,
      ]
        .filter(Boolean)
        .join("\n"),
      components: [],
    })
    .catch(() => {}); // the interaction token may have expired; the link is saved either way

  sendPage(res, 200, `Linked as ${nickname}`, "You can close this tab and head back to Discord.");
}

export function startWebServer(port: number) {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");

    if (req.method === "GET" && url.pathname.startsWith(CALLBACK_PREFIX)) {
      handleCallback(res, url).catch((err) => {
        console.error("[link] Callback error:", err);
        if (!res.headersSent) sendPage(res, 500, "Something went wrong", "I couldn't finish linking your account. Run <code>/link</code> in Discord to try again.");
      });
      return;
    }

    if (req.method === "GET" && url.pathname.startsWith(START_PREFIX)) {
      const entry = pending.get(url.pathname.slice(START_PREFIX.length));
      if (!entry?.loginUrl || entry.expiresAt <= Date.now()) {
        sendPage(res, 400, "Link expired", "I couldn't use this sign-in link, because it expired or was already used. Run <code>/link</code> in Discord again.");
        return;
      }
      res.writeHead(302, { Location: entry.loginUrl, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
      res.end();
      return;
    }

    if (url.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("Secretary Hipper is online.");
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
  });

  server.listen(port, () => {
    console.log(`[web] Listening on port ${port}`);
    // Print the sign-in return address so a bad PUBLIC_URL is easy to spot.
    const base = config.publicUrl ?? "";
    let host = "";
    try {
      host = new URL(base).host;
    } catch {}
    if (host && !host.includes("$")) console.log(`[web] Sign-in returns to ${base}${CALLBACK_PREFIX}…`);
    else console.warn(`[web] PUBLIC_URL looks wrong ("${base}"). /link won't work until it's a full address like https://your-app.up.railway.app`);
  });
  return server;
}
