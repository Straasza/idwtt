import type { AreaDef, EnemyDef } from "../engine/types.ts";

export const ENEMY_DEFS: EnemyDef[] = [
  {
    id: "training_dummy",
    name: "Straw Training Dummy",
    description: "Swings back on a rusty spring whenever you poke it.",
    rank: 2,
    level: 1,
    expReward: 18,
    wealthMin: 3,
    wealthMax: 7,
    stats: {
      hpMax: 24,
      str: 2,
      agl: 1,
      int: 1,
      spd: 0.8,
      eva: 0,
      critChance: 0.01,
    },
    attackStat: "physical",
    damageClass: "blunt",
    element: "none",
    drops: [
      { itemId: "splinter_wood", chance: 0.75, min: 1, max: 2 },
      { itemId: "stale_cracker", chance: 0.25, min: 1, max: 1 },
    ],
  },
  {
    id: "nagging_sparrow",
    name: "Nagging Courtyard Sparrow",
    description: "Master Kael's overly enthusiastic messenger bird. Fast, annoying, low HP.",
    rank: 3,
    level: 2,
    expReward: 26,
    wealthMin: 5,
    wealthMax: 11,
    stats: {
      hpMax: 18,
      str: 3,
      agl: 3,
      int: 1,
      spd: 1.5,
      eva: 1,
      critChance: 0.03,
    },
    attackStat: "physical",
    damageClass: "pierce",
    element: "air",
    drops: [
      { itemId: "stale_cracker", chance: 0.4, min: 1, max: 1 },
      { itemId: "lucky_pebble", chance: 0.08, min: 1, max: 1 },
    ],
  },
];

export const AREA_DEFS: AreaDef[] = [
  {
    id: "courtyard_drill",
    name: "Morning Drill",
    description: "A short 3-encounter drill in the yard. Just enough to satisfy Master Kael.",
    size: 3,
    returnSceneId: "courtyard",
    isIndoors: false,
    enemies: [
      { enemyId: "training_dummy", weight: 75 },
      { enemyId: "nagging_sparrow", weight: 25 },
    ],
    onClear: (ctx) => {
      ctx.giveWealth(15);
      ctx.log("You finished the Morning Drill and earned 15 copper coins.", "loot");
    },
  },
  {
    id: "endless_yard",
    name: "Endless Practice Yard",
    description: "Infinite sparring loop for testing combat, skills, and loot drops.",
    size: -1,
    returnSceneId: "courtyard",
    isIndoors: false,
    enemies: [
      { enemyId: "training_dummy", weight: 65 },
      { enemyId: "nagging_sparrow", weight: 35 },
    ],
  },
];
