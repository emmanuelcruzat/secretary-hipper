export interface WgPlayerSearchResult {
  nickname: string;
  account_id: number;
}

export interface WgPvpStats {
  battles: number;
  wins: number;
  survived_battles: number;
  damage_dealt: number;
  xp: number;
  frags: number;
}

export interface WgPlayerStats {
  accountId: number;
  nickname: string;
  pvp: WgPvpStats;
}

export interface WgShip {
  ship_id: number;
  name: string;
  tier: number;
  type: string; // Destroyer | Cruiser | Battleship | AirCarrier | Submarine
  nation: string;
}

export interface WgShipStats {
  accountId: number;
  shipId: number;
  pvp: WgPvpStats;
}

export interface YoutubeVideoDetails {
  videoId: string;
  title: string;
  thumbnailUrl: string;
  isLive: boolean;
  /** A scheduled premiere or livestream that hasn't started yet. */
  isUpcoming: boolean;
  scheduledStartTime?: string; // ISO
  channelTitle: string;
}
