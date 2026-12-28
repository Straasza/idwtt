import type { SceneDef } from "../engine/types.ts";

export const SCENE_DEFS: SceneDef[] = [
  {
    id: "bedroom",
    locationName: "Cozy Bedroom",
    isIndoors: true,
    description: (ctx) => {
      const rested = ctx.hasEffect("well_rested")
        ? "You feel suspiciously well-rested."
        : "Your quilt calls to you. Somewhere outside, Master Kael is shouting about morning drills.";
      return `A quiet room with a creaky bed, a hidden snack drawer, and zero training equipment. ${rested}`;
    },
    onStayTick: (ctx) => {
      // Passive gentle HP recovery while safely at home.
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
          ctx.log(
            'Master Kael: "Two dummies. That is all I ask before noon. Don\'t make me fetch the cold bucket."',
            "quest",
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
