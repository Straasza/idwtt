import type { TitleDef } from "../engine/types.ts";

export const TITLE_DEFS: TitleDef[] = [
  {
    id: "reluctant_sleeper",
    name: "Reluctant Sleeper",
    description: "Just five more minutes. Seriously.",
    modifiers: [{ target: "energyDrain", mult: 0.95 }],
  },
  {
    id: "certified_slacker",
    name: "Certified Slacker",
    description: "You perfected doing nothing so thoroughly that it counts as recovery.",
    modifiers: [
      { target: "energyEfficiencyBonus", flat: 0.05 },
      { target: "expGain", addPct: 0.05 },
    ],
  },
  {
    id: "accidental_brawler",
    name: "Accidental Brawler",
    description: "You only swung to end the drill faster. Somehow it worked.",
    modifiers: [
      { target: "str", flat: 1 },
      { target: "damageDealt", addPct: 0.08 },
    ],
  },
];
