import type { StatusEffectDef } from "../engine/types.ts";

export const EFFECT_DEFS: StatusEffectDef[] = [
  {
    id: "well_rested",
    name: "Well-Rested",
    description: "Fresh from a quality nap. +10% EXP gain and slower energy drain.",
    kind: "buff",
    badge: "Zz",
    color: "#3d757a",
    modifiers: () => [
      { target: "expGain", addPct: 0.1 },
      { target: "energyDrain", mult: 0.8 },
    ],
  },
  {
    id: "sugar_rush",
    name: "Sugar Rush",
    description: "Honey bun energy! +1 SPD and +15% energy efficiency.",
    kind: "buff",
    badge: "++",
    color: "#9e632f",
    modifiers: () => [
      { target: "spd", flat: 1 },
      { target: "energyEfficiencyBonus", flat: 0.15 },
    ],
  },
  {
    id: "fasting_pill_buff",
    name: "Fasting",
    description: "Sustained by a fasting pill. -25% stamina cost / energy drain.",
    kind: "buff",
    badge: "FP",
    color: "#3d757a",
    modifiers: () => [
      { target: "energyDrain", mult: 0.75 },
    ],
  },
];
