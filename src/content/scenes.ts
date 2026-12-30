import type { SceneDef } from "../engine/types.ts";

export const SCENE_DEFS: SceneDef[] = [
  // =========================================================================
  // CHAPTER 0: SERVANT PROLOGUE (Disjointed Tutorial State)
  // =========================================================================
  {
    id: "stewards_courtyard",
    areaName: "Sect Outskirts",
    locationName: (ctx) => (ctx.getFlag("ch0_stage", 0) === 0 ? "???" : "Steward's Courtyard"),
    isIndoors: false,
    description: (ctx) => {
      const stage = ctx.getFlag("ch0_stage", 0);
      if (stage === 0) {
        return ".. zzz.. you feel a nudge..";
      }
      if (stage === 1) {
        return "The sect's Steward is giving orders. Looks like Senior Servant Mu poked you awake: you can see her glaring at you in the side of your vision.";
      }
      if (stage === 2) {
        return "";
      }
      return "Dust and fallen leaves coat the flagstones of the Steward's Courtyard.";
    },
    choices: [
      {
        id: "ch0_wake_up",
        label: "=> Wake up",
        durationSec: 3,
        visible: (ctx) => ctx.getFlag("ch0_stage", 0) === 0,
        action: (ctx) => {
          ctx.setFlag("ch0_stage", 1);
          ctx.openDialogue(
            "Steward Hu",
            "...should be all your duties. Your seniors will cover the details.",
            true,
          );
        },
      },
      {
        id: "ch0_talk_mu",
        label: "=> Talk to Mu",
        tone: "dialogue",
        durationSec: 2,
        visible: (ctx) => ctx.getFlag("ch0_stage", 0) === 1,
        action: (ctx) => {
          ctx.setFlag("ch0_stage", 2);
          ctx.openDialogue(
            "Senior Servant Mu",
            "Dozing off on your first orders? Sect standards have truly fallen. Come, we'll put you to work regardless.",
            false,
            "Senior Servant Mu turns toward the yard, waiting for you to fall in step.",
          );
        },
      },
      {
        id: "ch0_follow_mu",
        label: "=> Follow Mu",
        durationSec: 2,
        visible: (ctx) => ctx.getFlag("ch0_stage", 0) === 2,
        action: (ctx) => {
          ctx.setFlag("ch0_stage", 3);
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
          );
          ctx.log("Received a Borrowed Broomstick! Equip it from your inventory.", "loot");
        },
      },
      {
        id: "ch0_sweep_1",
        label: "Sweep the courtyard",
        durationSec: 5,
        visible: (ctx) =>
          ctx.getFlag("ch0_stage", 0) === 3 && !ctx.getFlag("ch0_defiance_pending", false),
        enabled: (ctx) => ctx.isItemEquipped("broomstick"),
        disabledReason: "Equip Borrowed Broomstick",
        action: (ctx) => {
          ctx.setFlag("ch0_stage", 4);
          ctx.log("You swept a stretch of the courtyard.", "info");
        },
      },
      {
        id: "ch0_sweep_2",
        label: "Sweep the courtyard..",
        durationSec: 7,
        visible: (ctx) =>
          ctx.getFlag("ch0_stage", 0) === 4 && !ctx.getFlag("ch0_defiance_pending", false),
        enabled: (ctx) => ctx.isItemEquipped("broomstick"),
        disabledReason: "Equip Borrowed Broomstick",
        action: (ctx) => {
          ctx.setFlag("ch0_stage", 5);
          ctx.log("You swept more dust across the flagstones.", "info");
        },
      },
      {
        id: "ch0_sweep_3",
        label: "Sweep the courtyard....",
        durationSec: 10,
        visible: (ctx) =>
          ctx.getFlag("ch0_stage", 0) === 5 && !ctx.getFlag("ch0_defiance_pending", false),
        enabled: (ctx) => ctx.isItemEquipped("broomstick"),
        disabledReason: "Equip Borrowed Broomstick",
        action: (ctx) => {
          ctx.setFlag("ch0_stage", 6);
          ctx.openDialogue(
            "Senior Servant Mu",
            "Bored already? Well, let's move on.",
            false,
          );
        },
      },
      {
        id: "ch0_follow_mu_room",
        label: "=> Follow Mu",
        durationSec: 2,
        visible: (ctx) =>
          ctx.getFlag("ch0_stage", 0) === 6 && !ctx.getFlag("ch0_defiance_pending", false),
        action: (ctx) => {
          ctx.setFlag("ch0_stage", 7);
          ctx.moveToScene("servant_quarters", { keepDialogue: true });
          ctx.openDialogue(
            "Senior Servant Mu",
            "Here's where you'll stay. Now, let me know when you're done tidying the courtyard - I have more work for you.",
            true,
          );
          ctx.startQuest("tidy_courtyard", { sweep_courtyard: 3 });
        },
      },
      {
        id: "ch0_sweep_infinite",
        label: "Sweep the courtyard",
        durationSec: 5,
        repeatable: true,
        visible: (ctx) =>
          ctx.getFlag("ch0_stage", 0) >= 7 && !ctx.getFlag("ch0_defiance_pending", false),
        enabled: (ctx) => ctx.isItemEquipped("broomstick"),
        disabledReason: "Equip Borrowed Broomstick",
        action: (ctx) => {
          ctx.log("You swept the courtyard.", "info");
        },
      },
      {
        id: "ch0_to_quarters",
        label: "<= Return to Servant's Room",
        visible: (ctx) =>
          ctx.getFlag("ch0_stage", 0) >= 7 && !ctx.getFlag("ch0_defiance_pending", false),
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
        visible: (ctx) => !ctx.getFlag("ch0_defiance_pending", false),
        action: (ctx) => {
          ctx.heal(4);
          ctx.restoreEnergy(15);
        },
      },
      {
        id: "ch0_rummage_bed",
        label: "Rummage under the bed",
        visible: (ctx) =>
          !ctx.getFlag("found_quarters_blanket", false) && !ctx.getFlag("ch0_defiance_pending", false),
        action: (ctx) => {
          ctx.setFlag("found_quarters_blanket", true);
          ctx.giveItem("thick_blanket", 1);
          ctx.log("Found a Quilted Blanket under the bunk.", "loot");
        },
      },
      {
        id: "ch0_out_courtyard",
        label: "=> Step out to the courtyard",
        visible: (ctx) => !ctx.getFlag("ch0_defiance_pending", false),
        action: (ctx) => ctx.moveToScene("stewards_courtyard"),
      },
    ],
  },
  {
    id: "ch0_thwack",
    areaName: "Sect Outskirts",
    locationName: "???",
    isIndoors: false,
    description: "*THWACK*",
    choices: [
      {
        id: "ch0_wake_prison",
        label: "=> ???",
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
        action: (ctx) => {
          ctx.openDialogue(
            "Prison Guard",
            'Ah, you\'re awake. I\'ve been told you were sentenced to "soft lock", whatever that means.',
            true,
            undefined,
            { appendIfSameSpeaker: false },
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
        visible: (ctx) => !ctx.getFlag("found_bedroom_stash", false),
        action: (ctx) => {
          ctx.setFlag("found_bedroom_stash", true);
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
        action: (ctx) => ctx.moveToScene("pantry"),
      },
      {
        id: "go_courtyard",
        label: "=> Step Out to the Courtyard",
        action: (ctx) => ctx.moveToScene("courtyard"),
      },
    ],
  },
  {
    id: "pantry",
    areaName: "Sect Grounds",
    locationName: "Kitchen Pantry",
    isIndoors: true,
    description:
      "Shelves stacked with crackers, jars of jam, and a suspiciously warm tray of honey buns.",
    choices: [
      {
        id: "grab_cracker",
        label: "Pocket a Stale Cracker (Free)",
        action: (ctx) => {
          ctx.giveItem("stale_cracker", 1);
          ctx.log("Grabbed a Stale Cracker from the jar.", "loot");
        },
      },
      {
        id: "buy_honey_bun",
        label: "Buy Warm Honey Bun (20 copper)",
        enabled: (ctx) => ctx.player.wealth >= 20,
        disabledReason: "Need 20 copper",
        action: (ctx) => {
          if (ctx.spendWealth(20)) {
            ctx.giveItem("honey_bun", 1);
            ctx.log("Bought a Warm Honey Bun.", "loot");
          }
        },
      },
      {
        id: "back_bedroom",
        label: "<= Return to Bedroom",
        action: (ctx) => ctx.moveToScene("bedroom"),
      },
    ],
  },
  {
    id: "courtyard",
    areaName: "Sect Grounds",
    locationName: "Training Courtyard",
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
        visible: (ctx) => !ctx.getQuestState("prove_you_tried"),
        action: (ctx) => {
          ctx.openDialogue(
            "Master Kael",
            "Two dummies. That is all I ask before noon. Don't make me fetch the cold bucket.",
            true,
          );
          ctx.startQuest("prove_you_tried");
        },
      },
      {
        id: "start_drill",
        label: "Start Morning Drill (3)",
        tone: "combat",
        action: (ctx) => {
          ctx.unlockAction("defensive_slouch");
          ctx.enterArea("courtyard_drill");
        },
      },
      {
        id: "start_endless",
        label: "Spar in Endless Practice Yard (∞)",
        tone: "combat",
        action: (ctx) => ctx.enterArea("endless_yard"),
      },
      {
        id: "back_bedroom",
        label: "<= Retreat to Bedroom",
        action: (ctx) => ctx.moveToScene("bedroom"),
      },
    ],
  },
];
