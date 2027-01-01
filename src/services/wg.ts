import { config } from "../config.js";
import type {
  WgPlayerSearchResult,
  WgPlayerStats,
  WgPvpStats,
  WgShip,
  WgShipStats,
} from "../types.js";

const BASE_URL = `https://api.worldofwarships.${config.wgRegion}/wows`;
// Sign-in lives on the shared Wargaming.net ID API (WoWS has no auth methods of its own).
// Accounts are the same across Wargaming games, so the account_id works for WoWS too.
const AUTH_BASE_URL = `https://api.worldoftanks.${config.wgRegion}/wot`;

interface WgEnvelope<T> {
  status: "ok" | "error";
  data?: T;
  meta?: { page_total?: number };
  error?: { message: string };
}

async function wgRequest<T>(
  path: string,
  params: Record<string, string>,
  { method = "GET" }: { method?: "GET" | "POST" } = {},
): Promise<WgEnvelope<T>> {
  const url = new URL(`${path.startsWith("/auth/") ? AUTH_BASE_URL : BASE_URL}${path}`);
  const form = new URLSearchParams({ application_id: config.wgApiKey, ...params });

  // POST keeps secrets like access tokens out of URLs (and therefore out of logs).
  const res =
    method === "POST"
      ? await fetch(url, { method: "POST", body: form })
      : await fetch(`${url}?${form}`);
  const body = (await res.json()) as WgEnvelope<T>;

  if (body.status !== "ok" || body.data === undefined) {
    throw new Error(body.error?.message ?? `WG API request failed for ${path}`);
  }
  return body;
}

// Short-lived cache for read-only lookups, so repeated commands don't burn rate limits.
const cache = new Map<string, { expires: number; data: unknown }>();
const CACHE_MAX_ENTRIES = 500;

async function wgFetch<T>(
  path: string,
  params: Record<string, string>,
  { cacheMs = 0, fresh = false }: { cacheMs?: number; fresh?: boolean } = {},
): Promise<T> {
  const key = `${path}?${new URLSearchParams(params)}`;
  const hit = cache.get(key);
  if (!fresh && hit && hit.expires > Date.now()) return hit.data as T;

  const data = (await wgRequest<T>(path, params)).data as T;
  if (cacheMs > 0) {
    if (cache.size >= CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value!);
    cache.set(key, { expires: Date.now() + cacheMs, data });
  }
  return data;
}

const FIVE_MIN = 5 * 60 * 1000;

export class HiddenProfileError extends Error {
  constructor(public nickname?: string) {
    super("Player profile is hidden.");
  }
}

// ---- Wargaming.net ID sign-in ----

/**
 * Asks Wargaming for a login-page URL. Called from the bot (whose IP is allowed
 * on the API key) with nofollow=1, so the player's browser goes straight to
 * Wargaming's login page and never hits the IP-restricted API itself.
 */
export async function getLoginUrl(redirectUri: string): Promise<string> {
  const data = await wgFetch<{ location: string }>("/auth/login/", {
    nofollow: "1",
    redirect_uri: redirectUri,
  });
  return data.location;
}

/**
 * Confirms an access token is genuine by renewing it: Wargaming answers with the
 * account the token actually belongs to, so the account_id in the redirect URL
 * can't be faked. Returns that account ID and the renewed token.
 */
export async function verifyAccessToken(
  accessToken: string,
): Promise<{ accountId: number; accessToken: string }> {
  const data = await wgRequest<{ access_token: string; account_id: number }>(
    "/auth/prolongate/",
    { access_token: accessToken },
    { method: "POST" },
  );
  return { accountId: data.data!.account_id, accessToken: data.data!.access_token };
}

/** Revokes a token. We only need it once, to prove ownership. Best effort. */
export async function revokeAccessToken(accessToken: string): Promise<void> {
  await wgRequest("/auth/logout/", { access_token: accessToken }, { method: "POST" }).catch(
    (err) => console.warn("[wg] Token revoke failed:", err),
  );
}

export async function getNickname(accountId: number): Promise<string | null> {
  return (await getNicknames([accountId])).get(accountId) ?? null;
}

// The API accepts up to 100 account IDs per call.
function chunk<T>(items: T[], size = 100): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Current in-game nicknames, keyed by account ID. Missing accounts are left out. */
export async function getNicknames(accountIds: number[]): Promise<Map<number, string>> {
  const result = new Map<number, string>();
  for (const ids of chunk(accountIds)) {
    const data = await wgFetch<Record<string, { nickname: string } | null>>("/account/info/", {
      account_id: ids.join(","),
      fields: "nickname",
    });
    for (const id of ids) {
      const nickname = data[String(id)]?.nickname;
      if (nickname) result.set(id, nickname);
    }
  }
  return result;
}

/** Clan tag per account ID, or null when the player isn't in a clan. */
export async function getClanTags(accountIds: number[]): Promise<Map<number, string | null>> {
  type ClanAccountInfo = Record<string, { clan_id: number | null; clan?: { tag: string } | null } | null>;
  const result = new Map<number, string | null>();
  for (const ids of chunk(accountIds)) {
    const data = await wgFetch<ClanAccountInfo>("/clans/accountinfo/", {
      account_id: ids.join(","),
      extra: "clan",
      fields: "clan_id,clan.tag",
    });
    for (const id of ids) {
      result.set(id, data[String(id)]?.clan?.tag ?? null);
    }
  }
  return result;
}

export async function searchPlayer(
  nickname: string,
  { exact = false }: { exact?: boolean } = {},
): Promise<WgPlayerSearchResult | null> {
  const results = await wgFetch<WgPlayerSearchResult[]>("/account/list/", {
    search: nickname,
    limit: "5",
  });

  if (!results || results.length === 0) return null;

  const exactMatch = results.find(
    (r) => r.nickname.toLowerCase() === nickname.toLowerCase(),
  );
  if (exact) return exactMatch ?? null;
  return exactMatch ?? results[0];
}

/** Throws HiddenProfileError when the player has hidden their stats. */
export async function getPlayerStats(accountId: number): Promise<WgPlayerStats> {
  const entry = (await getPlayersStats([accountId])).get(accountId);
  if (!entry) throw new Error("Player not found.");
  if (entry.hidden) throw new HiddenProfileError(entry.nickname);
  return { accountId, nickname: entry.nickname, pvp: entry.pvp };
}

export interface PlayerSummary {
  nickname: string;
  hidden: boolean;
  pvp: WgPvpStats;
  lastBattleTime: number; // unix seconds
}

/** Random Battles totals for many players at once (100 per API call). */
export async function getPlayersStats(
  accountIds: number[],
  { fresh = false }: { fresh?: boolean } = {},
): Promise<Map<number, PlayerSummary>> {
  type AccountInfo = Record<
    string,
    {
      nickname: string;
      hidden_profile: boolean;
      last_battle_time: number;
      statistics: { pvp?: WgPvpStats } | null;
    } | null
  >;
  const empty: WgPvpStats = { battles: 0, wins: 0, survived_battles: 0, damage_dealt: 0, xp: 0, frags: 0 };
  const result = new Map<number, PlayerSummary>();

  for (const ids of chunk(accountIds)) {
    const data = await wgFetch<AccountInfo>(
      "/account/info/",
      {
        account_id: ids.join(","),
        fields:
          "nickname,hidden_profile,last_battle_time,statistics.pvp.battles,statistics.pvp.wins,statistics.pvp.survived_battles,statistics.pvp.damage_dealt,statistics.pvp.xp,statistics.pvp.frags",
      },
      { cacheMs: FIVE_MIN, fresh },
    );
    for (const id of ids) {
      const e = data[String(id)];
      if (!e) continue;
      const pvp = e.statistics?.pvp;
      result.set(id, {
        nickname: e.nickname,
        hidden: e.hidden_profile || !pvp,
        pvp: pvp ?? empty,
        lastBattleTime: e.last_battle_time ?? 0,
      });
    }
  }
  return result;
}

// ---- Clans ----

export interface ClanInfo {
  clanId: number;
  tag: string;
  name: string;
  membersCount: number;
  memberIds: number[];
  leaderName: string;
  createdAt: number; // unix seconds
  description: string;
}

export async function findClanByTag(tag: string): Promise<{ clanId: number; tag: string } | null> {
  const results = await wgFetch<{ clan_id: number; tag: string }[]>(
    "/clans/list/",
    { search: tag, limit: "10", fields: "clan_id,tag" },
    { cacheMs: FIVE_MIN },
  );
  const exact = results?.find((c) => c.tag.toLowerCase() === tag.toLowerCase());
  return exact ? { clanId: exact.clan_id, tag: exact.tag } : null;
}

export async function getClanInfo(clanId: number): Promise<ClanInfo | null> {
  type Resp = Record<string, {
    clan_id: number; tag: string; name: string; members_count: number; members_ids: number[];
    leader_name: string; created_at: number; description: string | null;
  } | null>;
  const data = await wgFetch<Resp>(
    "/clans/info/",
    {
      clan_id: String(clanId),
      fields: "clan_id,tag,name,members_count,members_ids,leader_name,created_at,description",
    },
    { cacheMs: FIVE_MIN },
  );
  const c = data[String(clanId)];
  if (!c) return null;
  return {
    clanId: c.clan_id,
    tag: c.tag,
    name: c.name,
    membersCount: c.members_count,
    memberIds: c.members_ids ?? [],
    leaderName: c.leader_name,
    createdAt: c.created_at,
    description: c.description ?? "",
  };
}

// ---- Ship details (for /shipinfo) ----

export interface ShipDetails {
  name: string;
  description?: string;
  is_premium?: boolean;
  is_special?: boolean;
  price_credit?: number;
  images?: { small?: string; large?: string } | null;
  default_profile?: {
    hull?: { health?: number } | null;
    mobility?: { max_speed?: number } | null;
    concealment?: { detect_distance_by_ship?: number; detect_distance_by_plane?: number } | null;
    artillery?: { distance?: number } | null;
    torpedoes?: { distance?: number } | null;
  } | null;
}

export async function getShipDetails(shipId: number): Promise<ShipDetails | null> {
  const data = await wgFetch<Record<string, ShipDetails | null>>(
    "/encyclopedia/ships/",
    {
      ship_id: String(shipId),
      fields: "name,description,is_premium,is_special,price_credit,images,default_profile",
    },
    { cacheMs: 60 * 60 * 1000 },
  );
  return data[String(shipId)] ?? null;
}

// ---- Ships encyclopedia (cached in memory, refreshed daily) ----

const SHIP_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
let shipCache: { ships: WgShip[]; byId: Map<number, WgShip>; fetchedAt: number } | null = null;
let shipLoad: Promise<WgShip[]> | null = null;

async function loadAllShips(): Promise<WgShip[]> {
  type ShipsResponse = Record<string, WgShip | null>;
  const ships: WgShip[] = [];
  let page = 1;
  let pageTotal = 1;

  do {
    const body = await wgRequest<ShipsResponse>("/encyclopedia/ships/", {
      fields: "ship_id,name,tier,type,nation",
      limit: "100",
      page_no: String(page),
    });
    for (const ship of Object.values(body.data ?? {})) {
      if (ship) ships.push(ship);
    }
    pageTotal = body.meta?.page_total ?? 1;
    page++;
  } while (page <= pageTotal);

  return ships;
}

export async function getAllShips(): Promise<WgShip[]> {
  if (shipCache && Date.now() - shipCache.fetchedAt < SHIP_CACHE_TTL_MS) {
    return shipCache.ships;
  }
  shipLoad ??= loadAllShips()
    .then((ships) => {
      shipCache = { ships, byId: new Map(ships.map((s) => [s.ship_id, s])), fetchedAt: Date.now() };
      return ships;
    })
    .finally(() => {
      shipLoad = null;
    });

  // Serve stale data while a refresh is in flight.
  return shipCache ? shipCache.ships : shipLoad;
}

/** Ships that are already cached; never waits on the network. For autocomplete. */
export function getCachedShips(): WgShip[] {
  if (!shipCache || Date.now() - shipCache.fetchedAt >= SHIP_CACHE_TTL_MS) {
    getAllShips().catch((err) => console.error("[wg] Ship list refresh failed:", err));
  }
  return shipCache?.ships ?? [];
}

export async function getShipById(shipId: number): Promise<WgShip | undefined> {
  await getAllShips();
  return shipCache?.byId.get(shipId);
}

export async function getShipStats(
  accountId: number,
  shipId: number,
): Promise<WgShipStats | "hidden" | null> {
  type ShipStatsResponse = Record<string, { ship_id: number; pvp: WgPvpStats }[] | null>;

  const data = await wgFetch<ShipStatsResponse>(
    "/ships/stats/",
    {
      account_id: String(accountId),
      ship_id: String(shipId),
      fields: "ship_id,pvp.battles,pvp.wins,pvp.survived_battles,pvp.damage_dealt,pvp.xp,pvp.frags",
    },
    { cacheMs: FIVE_MIN },
  );

  const entries = data[String(accountId)];
  if (entries === null || entries === undefined) return "hidden";
  const entry = entries.find((e) => e.ship_id === shipId);
  if (!entry || !entry.pvp?.battles) return null;
  return { accountId, shipId, pvp: entry.pvp };
}
