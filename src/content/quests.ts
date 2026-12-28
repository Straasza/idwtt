import type { QuestDef } from "../engine/types.ts";

export const QUEST_DEFS: QuestDef[] = [
  {
    id: "prove_you_tried",
    name: "Minimal Effort Compliance",
    giver: "Master Kael",
    description:
      "Master Kael won't let you nap until you knock over 2 Straw Training Dummies in the courtyard.",
    objectives: [
      {
        id: "defeat_dummies",
        description: "Defeat Straw Training Dummies",
        target: 2,
        event: "enemyKilled",
        progress: (payload) => {
          const ev = payload as { enemyDefId: string };
          return ev.enemyDefId === "training_dummy" ? 1 : 0;
        },
      },
    ],
    rewardSummary: "2× Warm Honey Bun, 30 copper, Iron Pot Lid",
    onComplete: (ctx) => {
      ctx.giveItem("honey_bun", 2);
      ctx.giveItem("pot_lid", 1);
      ctx.giveWealth(30);
    },
  },
];
