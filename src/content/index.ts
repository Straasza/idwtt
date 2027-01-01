import { type ContentPack, Registry } from "../engine/registry.ts";
import { req } from "../engine/requirements.ts";
import { createDefaultRules } from "../engine/rules.ts";
import { ACTION_DEFS } from "./actions.ts";
import { DIALOGUE_DEFS } from "./dialogues.ts";
import { EFFECT_DEFS } from "./effects.ts";
import { AREA_DEFS, ENEMY_DEFS } from "./enemies.ts";
import { ITEM_DEFS } from "./items.ts";
import { QUEST_DEFS } from "./quests.ts";
import { SCENE_DEFS } from "./scenes.ts";
import { SKILL_DEFS } from "./skills.ts";
import { TITLE_DEFS } from "./titles.ts";
import { TRIAL_DEFS } from "./trials.ts";
import { WEATHER_DEFS } from "./weather.ts";

/**
 * Assembles the complete ContentPack for "I Don't Want to Train!".
 * Swap, extend, or add new files under `src/content/` without touching the engine.
 */
export function createGameContent(): ContentPack {
  return {
    gameTitle: "I Don't Want to Train!",
    rules: createDefaultRules({
      enableClock: true,
      startSceneId: "stewards_courtyard",
      respawnSceneId: "bedroom",
      startTitleId: "reluctant_sleeper",
      startWeatherId: "clear",
      initialRevealedPanels: {
        encounter: false,
        player: false,
        inventory: false,
        log: false,
      },
      initialUnlockedSlots: {
        weapon: true,
        shield: false,
        head: false,
        body: false,
        leftArm: false,
        rightArm: false,
        legs: false,
        accessory1: false,
        accessory2: false,
        accessory3: false,
      },
    }),
    weather: new Registry(WEATHER_DEFS),
    titles: new Registry(TITLE_DEFS),
    effects: new Registry(EFFECT_DEFS),
    skills: new Registry(SKILL_DEFS),
    items: new Registry(ITEM_DEFS),
    enemies: new Registry(ENEMY_DEFS),
    areas: new Registry(AREA_DEFS),
    scenes: new Registry(SCENE_DEFS),
    dialogues: new Registry(DIALOGUE_DEFS),
    quests: new Registry(QUEST_DEFS),
    actions: new Registry(ACTION_DEFS),
    trials: new Registry(TRIAL_DEFS),
    startingItems: [],
    startingActions: [],
    // Only genuinely out-of-band reactive hooks need graphHooks now;
    // quest turn-ins, item bribes, and dialogue branches derive automatically from DialogueDef & EffectBlock.
    graphHooks: [
      {
        fromKind: "item",
        fromId: "broomstick",
        toKind: "dialogue",
        toId: "mu_defiance",
        label: "discard broom",
        dashed: true,
      },
      {
        fromKind: "task",
        fromId: "ch0_sweep_infinite",
        toKind: "quest",
        toId: "tidy_courtyard",
        label: "progresses (+1/sweep)",
        dashed: true,
      },
      {
        fromKind: "area",
        fromId: "courtyard_drill",
        toKind: "quest",
        toId: "prove_you_tried",
        label: "defeat 2× Straw Dummy",
        dashed: true,
      },
    ],
    setup: (ctx, events) => {
      // Reveal upper-left Stats & Equipment panel when the player equips their first item
      // (e.g. Borrowed Broomstick), trimming pre-equip prologue logs so when the Message Log
      // later fades in it starts cleanly from "Equipped Borrowed Broomstick." onwards.
      events.on("itemEquipped", () => {
        if (!ctx.player.revealedPanels.player) {
          ctx.clearLogs(1);
          ctx.revealPanels({ player: true });
        }
      });

      // Clear one-time arrival/milestone notices once the player leaves those scenes.
      events.on("sceneEntered", ({ fromSceneId }) => {
        if (
          fromSceneId === "stewards_courtyard" &&
          ctx.getFlag("ch0_courtyard_swept_notice", false)
        ) {
          ctx.setFlag("ch0_courtyard_swept_notice", false);
        }
        if (
          fromSceneId === "servant_labor_hall" &&
          ctx.getFlag("ch0_hall_first_visit_notice", false)
        ) {
          ctx.setFlag("ch0_hall_first_visit_notice", false);
        }
      });

      events.on("itemDiscarded", ({ itemId }) => {
        if (itemId !== "broomstick") return;
        const inCh0 =
          ctx.currentSceneId === "stewards_courtyard" ||
          ctx.currentSceneId === "servant_quarters";
        // Only active after Mu hands over the broomstick and before 'Bored already?' (ch0_sweep_3) finishes.
        if (
          !inCh0 ||
          !ctx.evaluateRequirement(req.taskDone("ch0_follow_mu")) ||
          ctx.evaluateRequirement(req.taskDone("ch0_sweep_3"))
        ) {
          return;
        }
        if (ctx.hasItem("broomstick", 1)) return;

        const tossedCount = ctx.getFlag("ch0_broom_tossed", 0);
        if (tossedCount === 0) {
          ctx.setFlag("ch0_broom_tossed", 1);
          ctx.setFlag("ch0_defiance_pending", true);
          ctx.cancelTask();
          ctx.openDialogueDef("mu_defiance");
        } else {
          ctx.setFlag("ch0_defiance_pending", false);
          ctx.cancelTask();
          ctx.closeDialogue();
          ctx.moveToScene("ch0_thwack");
        }
      });
    },
  };
}
