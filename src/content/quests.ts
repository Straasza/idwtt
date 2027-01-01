import type { QuestDef } from "../engine/types.ts";

export const QUEST_DEFS: QuestDef[] = [
  {
    id: "tidy_courtyard",
    name: "Tidy the Courtyard",
    giver: "Senior Servant Mu",
    description:
      "Finish sweeping the Courtyard and report back to Senior Servant Mu in the Servant Labor Hall.",
    manualTurnIn: true,
    objectives: [
      {
        id: "sweep_courtyard",
        description: "Sweep the Courtyard",
        target: 10,
        event: "taskCompleted",
        progress: (payload) => {
          const ev = payload as { choiceId: string };
          return ev.choiceId === "ch0_sweep_infinite" ? 1 : 0;
        },
      },
    ],
    rewardSummary: "10c",
    onReady: (ctx) => {
      if (!ctx.getFlag("ch0_courtyard_swept_once", false)) {
        ctx.setFlag("ch0_courtyard_swept_once", true);
        ctx.setFlag("ch0_courtyard_swept_notice", true);
      }
    },
    onComplete: (ctx) => {
      ctx.giveWealth(10);
      ctx.setFlag("ch0_courtyard_tidy", true);
    },
  },
  {
    id: "fasting_pills_delivery",
    name: "Late Fasting Pills",
    giver: "Senior Servant Mu",
    description:
      "Senior Servant Mu's latest delivery of fasting pills is overdue. Check on Apothecary Duan in the Mortal Market.",
    manualTurnIn: true,
    objectives: [
      {
        id: "check_duan",
        description: "Check on Apothecary Duan in the Mortal Market",
        target: 1,
        event: "taskCompleted",
        progress: (payload) => {
          const ev = payload as { choiceId: string };
          return ev.choiceId === "ch0_talk_duan" ? 1 : 0;
        },
      },
    ],
    rewardSummary: "TBD",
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
