import { config } from "../config.js";
import type { WgPlayerSearchResult, WgPlayerStats } from "../types.js";

const BASE_URL = `https://api.worldofwarships.${config.wgRegion}/wows`;

interface WgEnvelope<T> {
  status: "ok" | "error";
  data?: T;
  error?: { message: string };
}

async function wgFetch<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`${BASE_URL}${path}`);
  url.searchParams.set("application_id", config.wgApiKey);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  const res = await fetch(url);
  const body = (await res.json()) as WgEnvelope<T>;

  if (body.status !== "ok" || !body.data) {
    throw new Error(body.error?.message ?? `WG API request failed for ${path}`);
  }
  return body.data;
}

export async function searchPlayer(nickname: string): Promise<WgPlayerSearchResult | null> {
  const results = await wgFetch<WgPlayerSearchResult[]>("/account/list/", {
    search: nickname,
    limit: "5",
  });

  if (!results || results.length === 0) return null;

  const exactMatch = results.find(
    (r) => r.nickname.toLowerCase() === nickname.toLowerCase(),
  );
  return exactMatch ?? results[0];
}

export async function getPlayerStats(accountId: number): Promise<WgPlayerStats> {
  type AccountInfoResponse = Record<
    string,
    {
      nickname: string;
      statistics: { pvp: WgPlayerStats["pvp"] };
    }
  >;

  const data = await wgFetch<AccountInfoResponse>("/account/info/", {
    account_id: String(accountId),
    fields: "nickname,statistics.pvp",
  });

  const entry = data[String(accountId)];
  if (!entry) {
    throw new Error("Player stats not found (profile may be hidden).");
  }

  return {
    accountId,
    nickname: entry.nickname,
    pvp: entry.statistics.pvp,
  };
}
