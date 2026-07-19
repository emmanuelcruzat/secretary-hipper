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

export interface YoutubeVideoDetails {
  videoId: string;
  title: string;
  thumbnailUrl: string;
  isLive: boolean;
  channelTitle: string;
}
