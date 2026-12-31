import { type ContentPack, Registry } from "../engine/registry.ts";
import { req } from "../engine/requirements.ts";
import { createDefaultRules } from "../engine/rules.ts";
import { ACTION_DEFS } from "./actions.ts";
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
      enableClock: false,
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
    quests: new Registry(QUEST_DEFS),
    actions: new Registry(ACTION_DEFS),
    trials: new Registry(TRIAL_DEFS),
    startingItems: [],
    startingActions: [],
    graphHooks: [
      {
        fromKind: "item",
        fromId: "broomstick",
        toKind: "scene",
        toId: "ch0_thwack",
        label: "discard broomstick (YES / 2nd toss)",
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
      const sendToThwack = () => {
        ctx.setFlag("ch0_defiance_pending", false);
        ctx.cancelTask();
        ctx.closeDialogue();
        ctx.moveToScene("ch0_thwack");
      };

      events.on("itemDiscarded", ({ itemId }) => {
        if (itemId !== "broomstick") return;
        const inCh0 =
          ctx.currentSceneId === "stewards_courtyard" ||
          ctx.currentSceneId === "servant_quarters";
        if (!inCh0 || !ctx.evaluateRequirement(req.taskDone("ch0_follow_mu"))) return;
        if (ctx.hasItem("broomstick", 1)) return;

        const tossedCount = ctx.getFlag("ch0_broom_tossed", 0);
        if (tossedCount === 0) {
          ctx.setFlag("ch0_broom_tossed", 1);
          ctx.setFlag("ch0_defiance_pending", true);
          ctx.cancelTask();
          ctx.openDialogue(
            "Senior Servant Mu",
            "...throwing the broomstick away? Are you defying sect orders?",
            false,
            undefined,
            {
              dialogueId: "mu_defiance",
              choices: [
                {
                  id: "defy_yes",
                  label: "YES",
                  tone: "danger",
                  action: () => sendToThwack(),
                },
                {
                  id: "defy_no",
                  label: "NO",
                  action: (c) => {
                    c.setFlag("ch0_defiance_pending", false);
                    c.giveItem("broomstick", 1);
                    c.openDialogue(
                      "Senior Servant Mu",
                      "Then hold onto it properly.",
                      c.evaluateRequirement(req.taskDone("ch0_follow_mu_room")),
                      undefined,
                      { dialogueId: "mu_defiance_return" },
                    );
                  },
                },
              ],
            },
          );
        } else {
          sendToThwack();
        }
      });
    },
  };
}
