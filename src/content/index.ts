import { type ContentPack, Registry } from "../engine/registry.ts";
import { createDefaultRules } from "../engine/rules.ts";
import { ACTION_DEFS } from "./actions.ts";
import { EFFECT_DEFS } from "./effects.ts";
import { AREA_DEFS, ENEMY_DEFS } from "./enemies.ts";
import { ITEM_DEFS } from "./items.ts";
import { QUEST_DEFS } from "./quests.ts";
import { SCENE_DEFS } from "./scenes.ts";
import { SKILL_DEFS } from "./skills.ts";
import { TITLE_DEFS } from "./titles.ts";
import { WEATHER_DEFS } from "./weather.ts";

/**
 * Assembles the complete ContentPack for "I Don't Want to Train!".
 * Swap, extend, or add new files under `src/content/` without touching the engine.
 */
export function createGameContent(): ContentPack {
  return {
    gameTitle: "I Don't Want to Train!",
    rules: createDefaultRules({
      startSceneId: "bedroom",
      respawnSceneId: "bedroom",
      startTitleId: "reluctant_sleeper",
      startWeatherId: "clear",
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
    startingItems: [
      { itemId: "stale_cracker", amount: 3 },
    ],
    startingActions: ["daydream", "defensive_slouch"],
  };
}
