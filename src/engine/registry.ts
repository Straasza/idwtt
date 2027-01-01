import type { EventBus } from "./events.ts";
import type {
  AreaDef,
  DialogueDef,
  EnemyDef,
  EngineContext,
  EngineRules,
  GameEvents,
  GraphHookEdge,
  ItemDef,
  QuestDef,
  SceneDef,
  SkillDef,
  StatusEffectDef,
  TitleDef,
  ToggleActionDef,
  TrialDef,
  WeatherDef,
} from "./types.ts";

/**
 * Generic ID-indexed registry with duplicate-ID protection.
 */
export class Registry<T extends { id: string }> {
  private entries = new Map<string, T>();

  constructor(initial: readonly T[] = []) {
    for (const item of initial) {
      this.register(item);
    }
  }

  register(item: T): void {
    if (this.entries.has(item.id)) {
      throw new Error(`Duplicate registry id "${item.id}"`);
    }
    this.entries.set(item.id, item);
  }

  get(id: string): T | undefined {
    return this.entries.get(id);
  }

  require(id: string): T {
    const found = this.entries.get(id);
    if (!found) {
      throw new Error(`Missing registry entry "${id}"`);
    }
    return found;
  }

  has(id: string): boolean {
    return this.entries.has(id);
  }

  all(): T[] {
    return [...this.entries.values()];
  }

  ids(): string[] {
    return [...this.entries.keys()];
  }
}

/**
 * Complete game content definition bundle.
 * Swapping or extending content never requires editing the engine.
 */
export interface ContentPack {
  gameTitle: string;
  rules: EngineRules;
  weather: Registry<WeatherDef>;
  titles: Registry<TitleDef>;
  effects: Registry<StatusEffectDef>;
  skills: Registry<SkillDef>;
  items: Registry<ItemDef>;
  enemies: Registry<EnemyDef>;
  areas: Registry<AreaDef>;
  scenes: Registry<SceneDef>;
  dialogues: Registry<DialogueDef>;
  quests: Registry<QuestDef>;
  trials: Registry<TrialDef>;
  actions: Registry<ToggleActionDef>;
  startingItems?: Array<{ itemId: string; amount: number }>;
  startingActions?: string[];
  /** Optional reactive event edges documented for the dev state-graph visualizer. */
  graphHooks?: GraphHookEdge[];
  /** Optional content-level event bindings (e.g. reactive story triggers). */
  setup?: (ctx: EngineContext, events: EventBus<GameEvents>) => void;
}
