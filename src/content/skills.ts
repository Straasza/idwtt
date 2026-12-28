import type { SkillDef } from "../engine/types.ts";

/**
 * Sandbox vertical slice skills for "I Don't Want to Train!".
 *
 * Notice how every skill hooks into engine events declaratively —
 * adding, removing, or redesigning skills never touches `src/engine/`.
 */
export const SKILL_DEFS: SkillDef[] = [
  {
    id: "slacking",
    name: "Slacking",
    fullName: "Art of Slacking",
    category: "Lifestyle",
    description: "Gained passively whenever you avoid combat and linger peacefully.",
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
        xp: () => 2.5,
      },
    ],
  },
  {
    id: "reluctant_brawling",
    name: "Brawling",
    fullName: "Reluctant Brawling",
    category: "Combat",
    description: "Gained whenever you swing at an enemy just to get the fight over with.",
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
    fullName: "Ducking Trouble",
    category: "Combat",
    description: "Years of dodging lectures translate surprisingly well to dodging punches.",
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
    fullName: "Tactical Snacking",
    category: "Lifestyle",
    description: "Gained every time you eat consumables. Fuels bigger reserves.",
    effectSummary: (lvl) => `Max Energy +${lvl * 15}, Max HP +${lvl * 4}`,
    getModifiers: (lvl) => [
      { target: "energyMax", flat: lvl * 15 },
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
    fullName: "Stubborn Fasting",
    category: "Survival",
    description: "Gained when operating at 0 energy. Softens the low-energy efficiency penalty.",
    effectSummary: (lvl) => `Minimum energy efficiency floor +${Math.min(60, lvl * 3)}%`,
    getModifiers: (lvl) => [{ target: "energyFloorBonus", flat: Math.min(0.6, lvl * 0.03) }],
    hooks: [
      {
        event: "energyEmptyTick",
        xp: () => 4,
      },
    ],
  },
];
