import { req } from "../engine/requirements.ts";
import type { SceneDef } from "../engine/types.ts";

const DEFIANCE_PENDING = req.flag("ch0_defiance_pending", true);

const COURTYARD_SWEPT_ONCE = req.any(
  req.questReady("tidy_courtyard"),
  req.questDone("tidy_courtyard"),
);

const MARKET_UNLOCKED = req.any(
  req.questActive("fasting_pills_delivery"),
  req.questReady("fasting_pills_delivery"),
  req.questDone("fasting_pills_delivery"),
);

export const SCENE_DEFS: SceneDef[] = [
  // =========================================================================
  // CHAPTER 0: SERVANT PROLOGUE (Declarative Effects & DialogueDef)
  // =========================================================================
  {
    id: "stewards_courtyard",
    areaName: "Sect Outskirts",
    locationName: (ctx) =>
      ctx.evaluateRequirement(req.taskDone("ch0_wake_up")) ? "Courtyard" : "???",
    graphLabel: "Courtyard",
    isIndoors: false,
    description: (ctx) => {
      if (!ctx.evaluateRequirement(req.taskDone("ch0_wake_up"))) {
        return ".. zzz...\nYou feel someone poking you..";
      }
      if (!ctx.evaluateRequirement(req.taskDone("ch0_talk_mu"))) {
        return "The sect's Steward is giving orders to a new batch of servants.\nLooks like Senior Servant Mu poked you awake: you can see her glaring at you from the side of your vision.";
      }
      if (!ctx.evaluateRequirement(req.taskDone("ch0_follow_mu"))) {
        return "";
      }
      if (ctx.getFlag("ch0_courtyard_swept_notice", false)) {
        return "Courtyard swept! It looks like other servants are done with their chores too; many are now chatting in the courtyard.";
      }
      if (ctx.evaluateRequirement(COURTYARD_SWEPT_ONCE)) {
        return "The flagstones of the Courtyard are freshly swept. Off-duty servants linger nearby, chatting.";
      }
      return "Dust and fallen leaves coat the flagstones of the Courtyard.";
    },
    choices: [
      {
        id: "ch0_wake_up",
        label: "=> Wake up",
        durationSec: 3,
        finite: true,
        effects: { openDialogue: "hu_orders" },
      },
      {
        id: "ch0_talk_mu",
        label: "=> Talk to Mu",
        tone: "dialogue",
        durationSec: 2,
        finite: true,
        showWhen: req.taskDone("ch0_wake_up"),
        effects: { openDialogue: "mu_intro" },
      },
      {
        id: "ch0_follow_mu",
        label: "=> Follow Mu",
        durationSec: 2,
        finite: true,
        showWhen: req.taskDone("ch0_talk_mu"),
        effects: {
          giveItems: [{ itemId: "broomstick", amount: 1 }],
          openDialogue: "mu_broomstick",
          log: {
            text: "Received a Borrowed Broomstick! Equip it from your inventory.",
            tone: "loot",
          },
        },
        action: (ctx) => {
          ctx.revealPanels({
            encounter: true,
            inventory: true,
          });
        },
      },
      {
        id: "ch0_sweep_1",
        label: "Sweep the courtyard",
        durationSec: 2,
        finite: true,
        showWhen: req.taskDone("ch0_follow_mu"),
        hideWhen: DEFIANCE_PENDING,
        require: [{ req: req.itemEquipped("broomstick"), display: "explicit" }],
        effects: {
          unlockSkills: [{ skillId: "cleaning", level: 1 }],
          log: { text: "You swept a stretch of the courtyard.", tone: "info" },
        },
        action: (ctx) => {
          ctx.revealPanels({ log: true });
        },
      },
      {
        id: "ch0_sweep_2",
        label: "Sweep the courtyard..",
        durationSec: 3,
        finite: true,
        showWhen: req.taskDone("ch0_sweep_1"),
        hideWhen: DEFIANCE_PENDING,
        require: [{ req: req.itemEquipped("broomstick"), display: "explicit" }],
        effects: { log: { text: "You swept more dust across the flagstones.", tone: "info" } },
      },
      {
        id: "ch0_sweep_3",
        label: "Sweep the courtyard....",
        durationSec: 4.5,
        finite: true,
        showWhen: req.taskDone("ch0_sweep_2"),
        hideWhen: DEFIANCE_PENDING,
        require: [{ req: req.itemEquipped("broomstick"), display: "explicit" }],
        effects: { openDialogue: "mu_bored" },
      },
      {
        id: "ch0_follow_mu_room",
        label: "=> Follow Mu",
        durationSec: 2,
        finite: true,
        showWhen: req.taskDone("ch0_sweep_3"),
        hideWhen: DEFIANCE_PENDING,
        effects: {
          moveToScene: { sceneId: "servant_quarters", keepDialogue: true },
          openDialogue: "mu_quarters",
          startQuest: { questId: "tidy_courtyard", initialProgress: { sweep_courtyard: 3 } },
        },
      },
      {
        id: "ch0_sweep_infinite",
        label: "Sweep the courtyard",
        durationSec: 5,
        repeatable: true,
        showWhen: req.questActive("tidy_courtyard"),
        hideWhen: DEFIANCE_PENDING,
        require: [{ req: req.itemEquipped("broomstick"), display: "explicit" }],
        effects: { log: { text: "You swept the courtyard.", tone: "info" } },
      },
      {
        id: "ch0_gossip",
        label: "Gossip",
        tone: "dialogue",
        durationSec: 5,
        repeatable: true,
        showWhen: COURTYARD_SWEPT_ONCE,
        hideWhen: DEFIANCE_PENDING,
        effects: { openDialogue: "courtyard_gossip" },
      },
      {
        id: "ch0_to_labor_hall",
        label: "=> Servant Labor Hall",
        showWhen: req.taskDone("ch0_follow_mu_room"),
        hideWhen: DEFIANCE_PENDING,
        effects: { moveToScene: "servant_labor_hall" },
      },
      {
        id: "ch0_to_market",
        label: "=> Mortal Market",
        showWhen: MARKET_UNLOCKED,
        hideWhen: DEFIANCE_PENDING,
        effects: { moveToScene: "mortal_market" },
      },
      {
        id: "ch0_to_quarters",
        label: "<= Return to Servant's Room",
        showWhen: req.taskDone("ch0_follow_mu_room"),
        hideWhen: DEFIANCE_PENDING,
        effects: { moveToScene: "servant_quarters" },
      },
    ],
  },
  {
    id: "servant_quarters",
    areaName: "Sect Outskirts",
    locationName: "Servant's Room",
    isIndoors: true,
    description:
      "A small, plain room with a narrow wooden bunk, a washbasin, and a shuttered window.",
    onStayTick: (ctx) => {
      if (ctx.player.hp < ctx.player.derived.hpMax) {
        ctx.heal(0.5);
      }
    },
    choices: [
      {
        id: "ch0_rest",
        label: "Rest",
        tone: "rest",
        continuous: true,
        hideWhen: DEFIANCE_PENDING,
        action: (ctx) => {
          ctx.heal(4);
          ctx.restoreEnergy(8);
        },
      },
      {
        id: "ch0_rummage_bed",
        label: "Rummage under the bed",
        finite: true,
        hideWhen: DEFIANCE_PENDING,
        effects: {
          giveItems: [{ itemId: "thick_blanket", amount: 1 }],
          log: { text: "Found a Quilted Blanket under the bunk.", tone: "loot" },
        },
      },
      {
        id: "ch0_out_courtyard",
        label: "=> Step out to the Courtyard",
        hideWhen: DEFIANCE_PENDING,
        effects: { moveToScene: "stewards_courtyard" },
      },
    ],
  },
  {
    id: "servant_labor_hall",
    areaName: "Sect Outskirts",
    locationName: "Servant Labor Hall",
    isIndoors: true,
    description: (ctx) => {
      const base =
        "Notice boards, broom racks, and a worn ledger desk line the hall where servants receive their duties.";
      if (ctx.getFlag("ch0_hall_first_visit_notice", false)) {
        return `${base}\nA drunk Old Man seems to be sleeping at the hall entrance.`;
      }
      return base;
    },
    onEnter: (ctx) => {
      if (!ctx.getFlag("ch0_hall_entered", false)) {
        ctx.setFlag("ch0_hall_entered", true);
        ctx.setFlag("ch0_hall_first_visit_notice", true);
      }
    },
    choices: [
      {
        id: "ch0_hall_talk_mu",
        label: "Talk to Mu",
        graphLabel: "Talk to Mu (Labor Hall)",
        tone: "dialogue",
        showQuestBadge: true,
        effects: { openDialogue: "mu_labor_hall" },
      },
      {
        id: "ch0_hall_talk_old_bai",
        label: (ctx) =>
          ctx.evaluateRequirement(req.dialogueSeen("mu_about_old_bai"))
            ? "Talk to Old Bai"
            : "Talk to Drunk Old Man",
        graphLabel: "Talk to Old Bai",
        tone: "dialogue",
        effects: { openDialogue: "old_bai" },
      },
      {
        id: "ch0_hall_to_courtyard",
        label: "<= Step out to the Courtyard",
        effects: { moveToScene: "stewards_courtyard" },
      },
    ],
  },
  {
    id: "mortal_market",
    areaName: "Sect Outskirts",
    locationName: "Mortal Market",
    isIndoors: false,
    description:
      "Simple stalls line the sect outskirts; servants and merchants gather here to trade basic goods.",
    choices: [
      {
        id: "ch0_visit_general_store",
        label: "=> Visit General Store",
        effects: { moveToScene: "general_store", openDialogue: "po_shop" },
      },
      {
        id: "ch0_visit_apothecary",
        label: "=> Visit Apothecary",
        effects: { moveToScene: "apothecary", openDialogue: "duan_shop" },
      },
      {
        id: "ch0_market_to_courtyard",
        label: "<= Return to Courtyard",
        effects: { moveToScene: "stewards_courtyard" },
      },
    ],
  },
  {
    id: "general_store",
    areaName: "Sect Outskirts",
    locationName: "General Store",
    isIndoors: true,
    description: "",
    shop: {
      id: "general_store_shop",
      title: "General Store",
      items: [
        { itemId: "plum_wine", price: 50, stock: 1, restock: "daily" },
      ],
    },
    choices: [
      {
        id: "ch0_general_back_market",
        label: "<= Back to Mortal Market",
        effects: { moveToScene: "mortal_market" },
      },
    ],
  },
  {
    id: "apothecary",
    areaName: "Sect Outskirts",
    locationName: "Apothecary",
    isIndoors: true,
    description: "",
    shop: {
      id: "apothecary_shop",
      title: "Apothecary",
      items: [
        { itemId: "fasting_pill", price: 30, stock: 10 },
      ],
    },
    choices: [
      {
        id: "ch0_apothecary_back_market",
        label: "<= Back to Mortal Market",
        effects: { moveToScene: "mortal_market" },
      },
    ],
  },
  {
    id: "ch0_thwack",
    areaName: "Sect Outskirts",
    locationName: "???",
    graphLabel: "*THWACK* (Defiance)",
    isIndoors: false,
    description: "*THWACK*",
    choices: [
      {
        id: "ch0_wake_prison",
        label: "=> ???",
        finite: true,
        effects: { moveToScene: "sect_prison" },
      },
    ],
  },
  {
    id: "sect_prison",
    areaName: "Sect Grounds",
    locationName: "Sect Prison",
    isIndoors: true,
    description: "Cold stone walls and iron bars. There's nowhere to go.",
    choices: [
      {
        id: "talk_prison_guard",
        label: "Talk to Guard",
        tone: "dialogue",
        effects: { openDialogue: "prison_guard_softlock" },
      },
    ],
  },

  // =========================================================================
  // CHAPTER 1: EXISTING SANDBOX STATE (Preserved for testing / recovery)
  // =========================================================================
  {
    id: "bedroom",
    areaName: "Sect Grounds",
    locationName: "Cozy Bedroom",
    group: "sandbox",
    isIndoors: true,
    description: (ctx) => {
      const rested = ctx.hasEffect("well_rested")
        ? "You feel suspiciously well-rested."
        : "Your quilt calls to you. Somewhere outside, Master Kael is shouting about morning drills.";
      return `A quiet room with a creaky bed, a hidden snack drawer, and zero training equipment. ${rested}`;
    },
    onStayTick: (ctx) => {
      if (ctx.player.hp < ctx.player.derived.hpMax) {
        ctx.heal(1);
      }
    },
    choices: [
      {
        id: "take_nap",
        label: "Take a Power Nap (Restore HP & Energy)",
        tone: "rest",
        effects: {
          unlockAction: "daydream",
          log: { text: "You curled under the quilt for a nap.", tone: "info" },
        },
        action: (ctx) => {
          ctx.heal(ctx.player.derived.hpMax);
          ctx.restoreEnergy(ctx.player.derived.energyMax * 0.5);
          ctx.applyEffect("well_rested", 45);
        },
      },
      {
        id: "check_drawer",
        label: "Rummage Under the Bed",
        finite: true,
        effects: {
          giveItems: [
            { itemId: "broomstick", amount: 1 },
            { itemId: "thick_blanket", amount: 1 },
          ],
          log: {
            text: "Found a Borrowed Broomstick and Quilted Blanket! Equip them from your Inventory.",
            tone: "loot",
          },
        },
      },
      {
        id: "go_pantry",
        label: "=> Sneak to the Pantry",
        effects: { moveToScene: "pantry" },
      },
      {
        id: "go_courtyard",
        label: "=> Step Out to the Courtyard",
        effects: { moveToScene: "courtyard" },
      },
    ],
  },
  {
    id: "pantry",
    areaName: "Sect Grounds",
    locationName: "Kitchen Pantry",
    group: "sandbox",
    isIndoors: true,
    description:
      "Shelves stacked with crackers, jars of jam, and a suspiciously warm tray of honey buns.",
    choices: [
      {
        id: "grab_cracker",
        label: "Pocket a Stale Cracker (Free)",
        effects: {
          giveItems: [{ itemId: "stale_cracker", amount: 1 }],
          log: { text: "Grabbed a Stale Cracker from the jar.", tone: "loot" },
        },
      },
      {
        id: "buy_honey_bun",
        label: "Buy Warm Honey Bun (20 copper)",
        require: [{ req: req.wealth(20), display: "explicit", label: "Need 20 copper" }],
        effects: {
          spendWealth: 20,
          giveItems: [{ itemId: "honey_bun", amount: 1 }],
          log: { text: "Bought a Warm Honey Bun.", tone: "loot" },
        },
      },
      {
        id: "pantry_back_bedroom",
        label: "<= Return to Bedroom",
        effects: { moveToScene: "bedroom" },
      },
    ],
  },
  {
    id: "courtyard",
    areaName: "Sect Grounds",
    locationName: "Training Courtyard",
    group: "sandbox",
    isIndoors: false,
    description: (ctx) => {
      const q = ctx.getQuestState("prove_you_tried");
      if (!q) {
        return "Straw dummies line the dirt yard. Master Kael stands with arms crossed, waiting for you to show the bare minimum of effort.";
      }
      if (q.status === "active") {
        return "Master Kael watches from the porch with a stopwatch. Knock down two dummies so you can go back to bed.";
      }
      return "The courtyard is peaceful now that Master Kael is satisfied. The dummies still sway in the breeze if you want to test combat.";
    },
    choices: [
      {
        id: "talk_kael",
        label: "Talk to Master Kael",
        tone: "dialogue",
        hideWhen: req.any(req.questActive("prove_you_tried"), req.questDone("prove_you_tried")),
        effects: {
          openDialogue: "kael_intro",
          startQuest: "prove_you_tried",
        },
      },
      {
        id: "start_drill",
        label: "Start Morning Drill (3)",
        tone: "combat",
        effects: {
          unlockAction: "defensive_slouch",
          enterArea: "courtyard_drill",
          difficultyNote: "3× Straw Dummy (Rank 1)",
        },
      },
      {
        id: "start_endless",
        label: "Spar in Endless Practice Yard (∞)",
        tone: "combat",
        effects: {
          enterArea: "endless_yard",
          difficultyNote: "Endless sparring (Rank 1–2)",
        },
      },
      {
        id: "courtyard_back_bedroom",
        label: "<= Retreat to Bedroom",
        effects: { moveToScene: "bedroom" },
      },
    ],
  },
];
