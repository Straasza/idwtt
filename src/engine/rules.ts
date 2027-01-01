import type { EngineRules, PlayerState } from "./types.ts";

/** Calendar constants matching Proto23's time system (30-day months, 12-month years). */
export const HOUR_MINUTES = 60;
export const DAY_MINUTES = 1440;
export const WEEK_MINUTES = 10080;
export const MONTH_MINUTES = 43200;
export const YEAR_MINUTES = 518400;

export const ENEMY_RANK_LABELS: readonly string[] = [
  "???",
  "--G", "-G", "G", "G+",
  "-F", "F", "F+",
  "-E", "E", "E+",
  "-D", "D", "D+",
  "-C", "C", "C+",
  "-B", "B", "B+",
  "--A", "-A", "A", "A+", "A++",
  "--S", "-S", "S", "S+", "S++",
  "--SS", "-SS", "SS", "SS+", "SS++",
  "--SSS", "-SSS", "SSS", "SSS+", "SSS++",
] as const;

export const LUNAR_PHASES: ReadonlyArray<{ symbol: string; name: string }> = [
  { symbol: "○", name: "New Moon" },
  { symbol: "☽", name: "Waxing Crescent Moon" },
  { symbol: "◑", name: "First Quarter Moon" },
  { symbol: "◕", name: "Waxing Gibbous Moon" },
  { symbol: "●", name: "Full Moon" },
  { symbol: "◔", name: "Waning Gibbous Moon" },
  { symbol: "◐", name: "Last Quarter Moon" },
  { symbol: "☾", name: "Waning Crescent Moon" },
] as const;

/**
 * Default Proto23-inspired formulas.
 * Override any field in your ContentPack's `rules` to tune or redesign progression.
 */
export function createDefaultRules(overrides: Partial<EngineRules> = {}): EngineRules {
  return {
    enableClock: true,
    enableBoredom: false,
    // Year 1, Month 1, Day 1, 7:00 AM (Mon., Spring on Chinese calendar)
    startMinutes: 7 * HOUR_MINUTES,
    startSceneId: "bedroom",
    respawnSceneId: "bedroom",
    startTitleId: "reluctant_sleeper",
    startWeatherId: "clear",
    initialRevealedPanels: {
      encounter: true,
      player: true,
      inventory: true,
      log: true,
    },
    initialUnlockedSlots: {
      weapon: true,
      shield: true,
      head: true,
      body: true,
      leftArm: true,
      rightArm: true,
      legs: true,
      accessory1: true,
      accessory2: false,
      accessory3: false,
    },
    baseEnergyDrainPerTick: 0.1,
    startingStats: {
      str: 1,
      agl: 1,
      int: 1,
      spd: 1,
      hpMax: 40,
      energyMax: 200,
    },
    startingGrowthPotential: {
      hp: 1,
      str: 1,
      agl: 1,
      int: 1,
    },
    /** Proto23 player level curve: lvl * (2*lvl)^2 + lvl^2 */
    playerExpForNextLevel(level: number): number {
      const l = Math.max(1, level);
      return Math.round(l * (l * 2) ** 2 + l ** 2);
    },
    /** Proto23 skill level curve: round(50 + (lvl + 1)^ln(9*lvl + 1)) */
    skillExpForNextLevel(level: number): number {
      const l = Math.max(0, level);
      return Math.max(10, Math.round(50 + (l + 1) ** Math.log(9 * l + 1)));
    },
    /**
     * Proto23 energy efficiency curve:
     * At 100% energy -> 1.0 + effBonus.
     * At 0% energy   -> (0.2 + floorBonus) + effBonus (floorBonus capped at 0.6).
     */
    computeEfficiency(
      energy: number,
      energyMax: number,
      floorBonus: number,
      effBonus: number,
    ): number {
      const clampedFloor = Math.min(0.6, Math.max(0, floorBonus));
      const ratio = energyMax > 0 ? Math.max(0, Math.min(1, energy / energyMax)) : 0;
      const eff = (0.8 - clampedFloor) * ratio + (0.2 + clampedFloor) + effBonus;
      return Math.max(0, eff);
    },
    /** Proto23 inverse power-rank formula (lower = stronger). */
    computePowerRank(player: PlayerState): number {
      const d = player.derived;
      const sum = Math.max(1, d.agl + d.str + d.weaponStr + d.spd + d.int);
      const inner = Math.max(
        1,
        (d.agl + d.str + d.int + d.spd / Math.max(1, player.level)) *
          (512 / (d.luck * 0.1 + 1)),
      );
      const rank = Math.ceil(50_000_000_000_000 * (1 / ((sum ** 2) / Math.sqrt(inner))));
      return Math.max(1, rank);
    },
    ...overrides,
  };
}
