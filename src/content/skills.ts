import type { SkillDef } from "../engine/types.ts";

/**
 * Steep exponential XP curve for passive/AFK skills (Slacking, Fasting) so overnight
 * or multi-hour idling never floods the event log or shoots straight to Lv.10:
 *   Lv.1 = 3.0m | Lv.2 = 10.5m | Lv.3 = 29m | Lv.4 = 1.3h | Lv.5 = 3.2h | Lv.6 = 8.1h | Lv.10 = ~13d (at 1x)
 */
const PASSIVE_SKILL_XP_CURVE = (level: number): number => Math.round(180 * 2.5 ** Math.max(0, level));

/**
 * Declarative skill definitions.
 *
 * Two unlock pathways:
 * 1. Direct unlock at a fixed level via `unlockSkill(id, 1)` / `effects.unlockSkills`
 *    (e.g., first sweep unlocking Cleaning, or reading a martial manual).
 * 2. Invisible Lv.0 progression via event hooks: hidden from the Skills tab until reaching Lv.1,
 *    at which point `<Skill> unlocked` prints to the event log.
 */
export const SKILL_DEFS: SkillDef[] = [
  {
    id: "cleaning",
    name: "Cleaning",
    category: "Chores",
    description:
      "Steady broomwork and upkeep around the sect grounds. Builds light footwork and stamina discipline.",
    effectSummary: (lvl) =>
      `AGL +${(lvl * 1.5).toFixed(1)}%, Energy efficiency +${(lvl * 0.5).toFixed(1)}%`,
    getModifiers: (lvl) => [
      { target: "agl", addPct: lvl * 0.015 },
      { target: "energyEfficiencyBonus", flat: lvl * 0.005 },
    ],
    milestones: [
      {
        level: 3,
        description: "SPD +0.3",
        modifiers: [{ target: "spd", flat: 0.3 }],
      },
    ],
    hooks: [
      {
        event: "taskCompleted",
        xp: (payload) => {
          const ev = payload as { choiceId: string };
          // ch0_sweep_1 directly unlocks Cleaning at Lv.1; subsequent sweeps train it further.
          if (
            ev.choiceId === "ch0_sweep_2" ||
            ev.choiceId === "ch0_sweep_3" ||
            ev.choiceId === "ch0_sweep_infinite"
          ) {
            return 15;
          }
          return 0;
        },
      },
    ],
  },
  {
    id: "slacking",
    name: "Slacking",
    category: "Lifestyle",
    description: "Gained passively whenever you avoid tasks and linger peacefully.",
    xpForNextLevel: PASSIVE_SKILL_XP_CURVE,
    effectSummary: (lvl) =>
      `Energy efficiency +${(lvl * 1.5).toFixed(1)}%, Energy drain -${Math.min(40, lvl * 2)}%`,
    getModifiers: (lvl) => [
      { target: "energyEfficiencyBonus", flat: lvl * 0.015 },
      { target: "energyDrain", mult: Math.max(0.6, 1 - lvl * 0.02) },
    ],
    milestones: [
      {
        level: 2,
        description: "EXP Gain +4%",
        modifiers: [{ target: "expGain", addPct: 0.04 }],
      },
      {
        level: 5,
        description: "INT +1, Unlock Title 'Certified Slacker'",
        modifiers: [{ target: "int", flat: 1 }],
        grantTitleId: "certified_slacker",
      },
    ],
    hooks: [
      {
        event: "idleTick",
        xp: () => 1,
      },
    ],
  },
  {
    id: "reluctant_brawling",
    name: "Brawling",
    category: "Combat",
    description: "Gained whenever you trade blows in combat.",
    effectSummary: (lvl) => `STR +${(lvl * 3).toFixed(0)}%, Unarmed power +${(lvl * 0.5).toFixed(1)}`,
    getModifiers: (lvl) => [
      { target: "str", addPct: lvl * 0.03 },
      { target: "unarmedPower", flat: lvl * 0.5 },
    ],
    milestones: [
      {
        level: 2,
        description: "STR +1",
        modifiers: [{ target: "str", flat: 1 }],
      },
      {
        level: 5,
        description: "Crit Chance +2%, Unlock Title 'Accidental Brawler'",
        modifiers: [{ target: "critChance", flat: 0.02 }],
        grantTitleId: "accidental_brawler",
      },
    ],
    hooks: [
      {
        event: "attack",
        xp: (payload) => {
          const ev = payload as { attacker: string; enemyRank: number; hit: boolean };
          if (ev.attacker !== "player") return 0;
          return (ev.hit ? 6 : 2) + ev.enemyRank;
        },
      },
    ],
  },
  {
    id: "ducking_chores",
    name: "Evasion",
    category: "Combat",
    description: "Quick reflexes honed by slipping past danger.",
    effectSummary: (lvl) => `AGL +${(lvl * 2).toFixed(0)}%, Extra dodge +${(lvl * 0.8).toFixed(1)}%`,
    getModifiers: (lvl) => [
      { target: "agl", addPct: lvl * 0.02 },
      { target: "dodgeChance", flat: lvl * 0.008 },
    ],
    milestones: [
      {
        level: 3,
        description: "SPD +0.5",
        modifiers: [{ target: "spd", flat: 0.5 }],
      },
    ],
    hooks: [
      {
        event: "playerDodged",
        xp: (payload) => {
          const ev = payload as { enemyRank: number };
          return 8 + ev.enemyRank * 2;
        },
      },
    ],
  },
  {
    id: "snacking",
    name: "Snacking",
    category: "Lifestyle",
    description: "Gained every time you eat consumables. Fuels bigger reserves.",
    effectSummary: (lvl) => `Max Energy +${lvl * 5}, Max HP +${lvl * 4}`,
    getModifiers: (lvl) => [
      { target: "energyMax", flat: lvl * 5 },
      { target: "hpMax", flat: lvl * 4 },
    ],
    milestones: [
      {
        level: 2,
        description: "Luck +1",
        modifiers: [{ target: "luck", flat: 1 }],
      },
    ],
    hooks: [
      {
        event: "itemUsed",
        xp: (payload) => {
          const ev = payload as { category: string };
          return ev.category === "consumable" ? 25 : 0;
        },
      },
    ],
  },
  {
    id: "empty_stomach",
    name: "Fasting",
    category: "Survival",
    description: "Gained when operating at 0 energy. Softens the low-energy efficiency penalty.",
    xpForNextLevel: PASSIVE_SKILL_XP_CURVE,
    effectSummary: (lvl) => `Minimum energy efficiency floor +${Math.min(60, lvl * 3)}%`,
    getModifiers: (lvl) => [{ target: "energyFloorBonus", flat: Math.min(0.6, lvl * 0.03) }],
    hooks: [
      {
        event: "energyEmptyTick",
        xp: () => 1,
      },
    ],
  },
];
