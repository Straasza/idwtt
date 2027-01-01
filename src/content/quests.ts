import type { QuestDef } from "../engine/types.ts";

export const QUEST_DEFS: QuestDef[] = [
  {
    id: "tidy_courtyard",
    name: "Tidy the Courtyard",
    giver: "Senior Servant Mu",
    description:
      "Finish sweeping the Courtyard and report back to Senior Servant Mu in the Servant Labor Hall.",
    manualTurnIn: true,
    repeatable: "daily",
    hideDailyTagOnFirst: true,
    readyHint: "Report back to Senior Servant Mu (Servant Labor Hall)",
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
    description: (ctx) =>
      ctx.getQuestState("fasting_pills_delivery")?.status === "ready"
        ? "You picked up the Crate of Fasting Pills from Apothecary Duan. Turn it in to Senior Servant Mu in the Servant Labor Hall."
        : "Senior Servant Mu's latest delivery of fasting pills is overdue. Check on Apothecary Duan in the Mortal Market.",
    manualTurnIn: true,
    readyHint: "Turn in Crate of Fasting Pills to Senior Servant Mu (Servant Labor Hall)",
    objectives: [
      {
        id: "check_duan",
        description: "Pick up the fasting pills from Apothecary Duan",
        target: 1,
        event: "itemAdded",
        progress: (payload) => {
          const ev = payload as { itemId: string };
          return ev.itemId === "crate_fasting_pills" ? 1 : 0;
        },
      },
    ],
    rewardSummary: "10c, 5× Fasting Pill",
    onComplete: (ctx) => {
      ctx.giveWealth(10);
      ctx.giveItem("fasting_pill", 5);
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
