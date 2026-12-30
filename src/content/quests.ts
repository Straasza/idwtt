import type { QuestDef } from "../engine/types.ts";

export const QUEST_DEFS: QuestDef[] = [
  {
    id: "tidy_courtyard",
    name: "Tidy the Courtyard",
    giver: "Senior Servant Mu",
    description:
      "Finish sweeping the Steward's Courtyard and let Senior Servant Mu know when you're done.",
    objectives: [
      {
        id: "sweep_courtyard",
        description: "Sweep the Steward's Courtyard",
        target: 10,
        event: "taskCompleted",
        progress: (payload) => {
          const ev = payload as { choiceId: string };
          return ev.choiceId === "ch0_sweep_infinite" ? 1 : 0;
        },
      },
    ],
    rewardSummary: "Further duties from Senior Servant Mu",
    onComplete: (ctx) => {
      ctx.setFlag("ch0_courtyard_tidy", true);
    },
  },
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
