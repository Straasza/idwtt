import { req } from "../engine/requirements.ts";
import type { SceneDef } from "../engine/types.ts";

const DEFIANCE_PENDING = req.flag("ch0_defiance_pending", true);

export const SCENE_DEFS: SceneDef[] = [
  // =========================================================================
  // CHAPTER 0: SERVANT PROLOGUE (Declarative Requirement-Driven State Graph)
  // =========================================================================
  {
    id: "stewards_courtyard",
    areaName: "Sect Outskirts",
    locationName: (ctx) =>
      ctx.evaluateRequirement(req.taskDone("ch0_wake_up")) ? "Steward's Courtyard" : "???",
    graphLabel: "Steward's Courtyard",
    isIndoors: false,
    description: (ctx) => {
      if (!ctx.evaluateRequirement(req.taskDone("ch0_wake_up"))) {
        return ".. zzz.. you feel a nudge..";
      }
      if (!ctx.evaluateRequirement(req.taskDone("ch0_talk_mu"))) {
        return "The sect's Steward is giving orders. Looks like Senior Servant Mu poked you awake: you can see her glaring at you in the side of your vision.";
      }
      if (!ctx.evaluateRequirement(req.taskDone("ch0_follow_mu"))) {
        return "";
      }
      return "Dust and fallen leaves coat the flagstones of the Steward's Courtyard.";
    },
    choices: [
      {
        id: "ch0_wake_up",
        label: "=> Wake up",
        durationSec: 3,
        finite: true,
        produces: {
          dialogueId: "hu_orders",
          dialogueSpeaker: "Steward Hu",
        },
        action: (ctx) => {
          ctx.openDialogue(
            "Steward Hu",
            "...should be all your duties. Your seniors will cover the details.",
            true,
            undefined,
            { dialogueId: "hu_orders" },
          );
        },
      },
      {
        id: "ch0_talk_mu",
        label: "=> Talk to Mu",
        tone: "dialogue",
        durationSec: 2,
        finite: true,
        showWhen: req.taskDone("ch0_wake_up"),
        produces: {
          dialogueId: "mu_intro",
          dialogueSpeaker: "Senior Servant Mu",
        },
        action: (ctx) => {
          ctx.openDialogue(
            "Senior Servant Mu",
            "Dozing off on your first orders? Sect standards have truly fallen. Come, we'll put you to work regardless.",
            false,
            "Senior Servant Mu turns toward the yard, waiting for you to fall in step.",
            { dialogueId: "mu_intro" },
          );
        },
      },
      {
        id: "ch0_follow_mu",
        label: "=> Follow Mu",
        durationSec: 2,
        finite: true,
        showWhen: req.taskDone("ch0_talk_mu"),
        produces: {
          dialogueId: "mu_broomstick",
          dialogueSpeaker: "Senior Servant Mu",
          grantsItems: ["broomstick"],
        },
        action: (ctx) => {
          ctx.revealPanels({
            encounter: true,
            player: true,
            inventory: true,
          });
          ctx.giveItem("broomstick", 1);
          ctx.openDialogue(
            "Senior Servant Mu",
            "Here's a broomstick. Now, start sweeping.",
            false,
            undefined,
            { dialogueId: "mu_broomstick" },
          );
          ctx.log("Received a Borrowed Broomstick! Equip it from your inventory.", "loot");
        },
      },
      {
        id: "ch0_sweep_1",
        label: "Sweep the courtyard",
        durationSec: 5,
        finite: true,
        showWhen: req.taskDone("ch0_follow_mu"),
        hideWhen: DEFIANCE_PENDING,
        require: [{ req: req.itemEquipped("broomstick"), display: "explicit" }],
        action: (ctx) => {
          ctx.log("You swept a stretch of the courtyard.", "info");
        },
      },
      {
        id: "ch0_sweep_2",
        label: "Sweep the courtyard..",
        durationSec: 7,
        finite: true,
        showWhen: req.taskDone("ch0_sweep_1"),
        hideWhen: DEFIANCE_PENDING,
        require: [{ req: req.itemEquipped("broomstick"), display: "explicit" }],
        action: (ctx) => {
          ctx.log("You swept more dust across the flagstones.", "info");
        },
      },
      {
        id: "ch0_sweep_3",
        label: "Sweep the courtyard....",
        durationSec: 10,
        finite: true,
        showWhen: req.taskDone("ch0_sweep_2"),
        hideWhen: DEFIANCE_PENDING,
        require: [{ req: req.itemEquipped("broomstick"), display: "explicit" }],
        produces: {
          dialogueId: "mu_bored",
          dialogueSpeaker: "Senior Servant Mu",
        },
        action: (ctx) => {
          ctx.openDialogue(
            "Senior Servant Mu",
            "Bored already? Well, let's move on.",
            false,
            undefined,
            { dialogueId: "mu_bored" },
          );
        },
      },
      {
        id: "ch0_follow_mu_room",
        label: "=> Follow Mu",
        durationSec: 2,
        finite: true,
        showWhen: req.taskDone("ch0_sweep_3"),
        hideWhen: DEFIANCE_PENDING,
        produces: {
          dialogueId: "mu_quarters",
          dialogueSpeaker: "Senior Servant Mu",
          movesToSceneId: "servant_quarters",
          startsQuestId: "tidy_courtyard",
        },
        action: (ctx) => {
          ctx.moveToScene("servant_quarters", { keepDialogue: true });
          ctx.openDialogue(
            "Senior Servant Mu",
            "Here's where you'll stay. Now, let me know when you're done tidying the courtyard - I have more work for you.",
            true,
            undefined,
            { dialogueId: "mu_quarters" },
          );
          ctx.startQuest("tidy_courtyard", { sweep_courtyard: 3 });
        },
      },
      {
        id: "ch0_sweep_infinite",
        label: "Sweep the courtyard",
        durationSec: 5,
        repeatable: true,
        showWhen: req.taskDone("ch0_follow_mu_room"),
        hideWhen: DEFIANCE_PENDING,
        require: [{ req: req.itemEquipped("broomstick"), display: "explicit" }],
        action: (ctx) => {
          ctx.log("You swept the courtyard.", "info");
        },
      },
      {
        id: "ch0_to_quarters",
        label: "<= Return to Servant's Room",
        showWhen: req.taskDone("ch0_follow_mu_room"),
        hideWhen: DEFIANCE_PENDING,
        produces: {
          movesToSceneId: "servant_quarters",
        },
        action: (ctx) => ctx.moveToScene("servant_quarters"),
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
        durationSec: 1,
        repeatable: true,
        hideWhen: DEFIANCE_PENDING,
        action: (ctx) => {
          ctx.heal(4);
          ctx.restoreEnergy(15);
        },
      },
      {
        id: "ch0_rummage_bed",
        label: "Rummage under the bed",
        finite: true,
        hideWhen: DEFIANCE_PENDING,
        produces: {
          grantsItems: ["thick_blanket"],
        },
        action: (ctx) => {
          ctx.giveItem("thick_blanket", 1);
          ctx.log("Found a Quilted Blanket under the bunk.", "loot");
        },
      },
      {
        id: "ch0_out_courtyard",
        label: "=> Step out to the courtyard",
        hideWhen: DEFIANCE_PENDING,
        produces: {
          movesToSceneId: "stewards_courtyard",
        },
        action: (ctx) => ctx.moveToScene("stewards_courtyard"),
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
        produces: {
          movesToSceneId: "sect_prison",
        },
        action: (ctx) => ctx.moveToScene("sect_prison"),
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
        produces: {
          dialogueId: "prison_guard_softlock",
          dialogueSpeaker: "Prison Guard",
          dialogueCosmetic: true,
        },
        action: (ctx) => {
          ctx.openDialogue(
            "Prison Guard",
            'Ah, you\'re awake. I\'ve been told you were sentenced to "soft lock", whatever that means.',
            true,
            undefined,
            { dialogueId: "prison_guard_softlock", appendIfSameSpeaker: false },
          );
        },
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
        action: (ctx) => {
          ctx.heal(ctx.player.derived.hpMax);
          ctx.restoreEnergy(ctx.player.derived.energyMax * 0.5);
          ctx.applyEffect("well_rested", 45);
          ctx.unlockAction("daydream");
          ctx.log("You curled under the quilt for a nap.", "info");
        },
      },
      {
        id: "check_drawer",
        label: "Rummage Under the Bed",
        finite: true,
        produces: {
          grantsItems: ["broomstick", "thick_blanket"],
        },
        action: (ctx) => {
          ctx.giveItem("broomstick", 1);
          ctx.giveItem("thick_blanket", 1);
          ctx.log(
            "Found a Borrowed Broomstick and Quilted Blanket! Equip them from your Inventory.",
            "loot",
          );
        },
      },
      {
        id: "go_pantry",
        label: "=> Sneak to the Pantry",
        produces: { movesToSceneId: "pantry" },
        action: (ctx) => ctx.moveToScene("pantry"),
      },
      {
        id: "go_courtyard",
        label: "=> Step Out to the Courtyard",
        produces: { movesToSceneId: "courtyard" },
        action: (ctx) => ctx.moveToScene("courtyard"),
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
        produces: { grantsItems: ["stale_cracker"] },
        action: (ctx) => {
          ctx.giveItem("stale_cracker", 1);
          ctx.log("Grabbed a Stale Cracker from the jar.", "loot");
        },
      },
      {
        id: "buy_honey_bun",
        label: "Buy Warm Honey Bun (20 copper)",
        require: [{ req: req.wealth(20), display: "explicit", label: "Need 20 copper" }],
        produces: { grantsItems: ["honey_bun"] },
        action: (ctx) => {
          if (ctx.spendWealth(20)) {
            ctx.giveItem("honey_bun", 1);
            ctx.log("Bought a Warm Honey Bun.", "loot");
          }
        },
      },
      {
        id: "pantry_back_bedroom",
        label: "<= Return to Bedroom",
        produces: { movesToSceneId: "bedroom" },
        action: (ctx) => ctx.moveToScene("bedroom"),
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
        produces: {
          dialogueId: "kael_intro",
          dialogueSpeaker: "Master Kael",
          startsQuestId: "prove_you_tried",
        },
        action: (ctx) => {
          ctx.openDialogue(
            "Master Kael",
            "Two dummies. That is all I ask before noon. Don't make me fetch the cold bucket.",
            true,
            undefined,
            { dialogueId: "kael_intro" },
          );
          ctx.startQuest("prove_you_tried");
        },
      },
      {
        id: "start_drill",
        label: "Start Morning Drill (3)",
        tone: "combat",
        produces: {
          entersAreaId: "courtyard_drill",
          difficultyNote: "3× Straw Dummy (Rank 1)",
        },
        action: (ctx) => {
          ctx.unlockAction("defensive_slouch");
          ctx.enterArea("courtyard_drill");
        },
      },
      {
        id: "start_endless",
        label: "Spar in Endless Practice Yard (∞)",
        tone: "combat",
        produces: {
          entersAreaId: "endless_yard",
          difficultyNote: "Endless sparring (Rank 1–2)",
        },
        action: (ctx) => ctx.enterArea("endless_yard"),
      },
      {
        id: "courtyard_back_bedroom",
        label: "<= Retreat to Bedroom",
        produces: { movesToSceneId: "bedroom" },
        action: (ctx) => ctx.moveToScene("bedroom"),
      },
    ],
  },
];
