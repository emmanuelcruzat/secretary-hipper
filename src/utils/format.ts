import type { WgPvpStats } from "../types.js";

export interface DerivedStats {
  battles: number;
  winRate: number; // percent
  survivalRate: number;
  avgDamage: number;
  avgXp: number;
  avgFrags: number;
}

export function derive(pvp: WgPvpStats): DerivedStats {
  const b = pvp.battles || 0;
  return {
    battles: b,
    winRate: b ? (pvp.wins / b) * 100 : 0,
    survivalRate: b ? (pvp.survived_battles / b) * 100 : 0,
    avgDamage: b ? pvp.damage_dealt / b : 0,
    avgXp: b ? pvp.xp / b : 0,
    avgFrags: b ? pvp.frags / b : 0,
  };
}

export const pct = (n: number) => `${n.toFixed(2)}%`;
export const int = (n: number) => Math.round(n).toLocaleString("en-US");

export const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
