import type { ToggleActionDef } from "../engine/types.ts";

export const ACTION_DEFS: ToggleActionDef[] = [
  {
    id: "daydream",
    name: "Daydream",
    description: "Idle stance: slowly recovers HP and Energy while outside of combat.",
    condition: (ctx) => !ctx.combat.active,
    onTick: (ctx) => {
      ctx.heal(1.5);
      ctx.restoreEnergy(2.5);
    },
  },
  {
    id: "defensive_slouch",
    name: "Defensive Slouch",
    description: "Combat posture: -20% damage taken, -10% damage dealt.",
    modifiers: [
      { target: "damageTaken", mult: 0.8 },
      { target: "damageDealt", mult: 0.9 },
    ],
  },
];
