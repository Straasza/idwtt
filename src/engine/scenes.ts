import type { EventBus } from "./events.ts";
import type { Registry } from "./registry.ts";
import { DAY_MINUTES } from "./rules.ts";
import type { EngineContext, GameEvents, QuestDef, QuestState, SceneDef } from "./types.ts";

function absoluteDay(totalMinutes: number): number {
  return Math.floor(Math.max(0, totalMinutes) / DAY_MINUTES);
}

/**
 * Manages scenes/locations and declarative event-driven quests (including daily quests).
 */
export class SceneQuestSystem {
  currentSceneId: string;
  readonly quests = new Map<string, QuestState>();
  private questUnsubs: Array<() => void> = [];

  constructor(
    private readonly sceneRegistry: Registry<SceneDef>,
    private readonly questRegistry: Registry<QuestDef>,
    private readonly events: EventBus<GameEvents>,
    startSceneId: string,
  ) {
    this.currentSceneId = startSceneId;
  }

  reset(startSceneId: string): void {
    this.currentSceneId = startSceneId;
    this.quests.clear();
  }

  load(currentSceneId: string, savedQuests: Record<string, QuestState>): void {
    if (this.sceneRegistry.has(currentSceneId)) {
      this.currentSceneId = currentSceneId;
    }
    this.quests.clear();
    for (const [id, q] of Object.entries(savedQuests)) {
      if (!this.questRegistry.has(id)) continue;
      this.quests.set(id, {
        id,
        status: q.status,
        progress: { ...q.progress },
        completions: q.completions ?? (q.status === "completed" ? 1 : 0),
        ...(q.lastCompletedDay !== undefined ? { lastCompletedDay: q.lastCompletedDay } : {}),
      });
    }
  }

  exportQuests(): Record<string, QuestState> {
    const out: Record<string, QuestState> = {};
    for (const [id, state] of this.quests.entries()) {
      out[id] = {
        id,
        status: state.status,
        progress: { ...state.progress },
        completions: state.completions,
        ...(state.lastCompletedDay !== undefined ? { lastCompletedDay: state.lastCompletedDay } : {}),
      };
    }
    return out;
  }

  bindQuestHooks(ctx: EngineContext): void {
    for (const unsub of this.questUnsubs) unsub();
    this.questUnsubs = [];

    for (const def of this.questRegistry.all()) {
      for (const obj of def.objectives) {
        const unsub = this.events.on(obj.event, (payload) => {
          const state = this.quests.get(def.id);
          if (!state || state.status !== "active") return;
          const current = state.progress[obj.id] ?? 0;
          if (current >= obj.target) return;

          const delta = obj.progress(payload, ctx);
          if (delta <= 0) return;

          state.progress[obj.id] = Math.min(obj.target, current + delta);
          this.checkQuestCompletion(def, state, ctx);
        });
        this.questUnsubs.push(unsub);
      }
    }
  }

  getCurrentScene(): SceneDef {
    return this.sceneRegistry.require(this.currentSceneId);
  }

  moveTo(sceneId: string, ctx: EngineContext): boolean {
    const next = this.sceneRegistry.get(sceneId);
    if (!next) return false;
    const prev = this.currentSceneId;
    this.currentSceneId = next.id;
    next.onEnter?.(ctx);
    this.events.emit("sceneEntered", { sceneId: next.id, fromSceneId: prev });
    return true;
  }

  /**
   * True when a `repeatable: "daily"` quest has been completed previously, is NOT currently
   * active or ready, and the calendar has advanced to a strictly newer day since last completion.
   */
  isDailyAvailable(questId: string, totalMinutes: number): boolean {
    const def = this.questRegistry.get(questId);
    if (!def || def.repeatable !== "daily") return false;
    const state = this.quests.get(questId);
    if (!state || state.status !== "completed") return false;
    if (state.lastCompletedDay === undefined) return true;
    return absoluteDay(totalMinutes) > state.lastCompletedDay;
  }

  canStartQuest(questId: string, totalMinutes: number): boolean {
    const def = this.questRegistry.get(questId);
    if (!def) return false;
    const existing = this.quests.get(questId);
    if (!existing) return true;
    return this.isDailyAvailable(questId, totalMinutes);
  }

  startQuest(
    questId: string,
    ctx: EngineContext,
    initialProgress?: Record<string, number>,
  ): boolean {
    const def = this.questRegistry.get(questId);
    if (!def) return false;
    const existing = this.quests.get(questId);
    if (existing && !this.isDailyAvailable(questId, ctx.time.totalMinutes)) {
      return false;
    }

    const progress: Record<string, number> = {};
    for (const obj of def.objectives) {
      const initVal = initialProgress?.[obj.id] ?? 0;
      progress[obj.id] = Math.max(0, Math.min(obj.target, initVal));
    }

    this.quests.set(questId, {
      id: questId,
      status: "active",
      progress,
      completions: existing?.completions ?? 0,
      ...(existing?.lastCompletedDay !== undefined ? { lastCompletedDay: existing.lastCompletedDay } : {}),
    });
    const isDailyRun = def.repeatable === "daily" && (existing?.completions ?? 0) >= 1;
    ctx.log(`Quest Started: ${isDailyRun ? "[Daily] " : ""}${def.name}`, "quest");
    this.events.emit("questStarted", { questId });
    this.checkQuestCompletion(def, this.quests.get(questId)!, ctx);
    return true;
  }

  getQuestState(questId: string): QuestState | undefined {
    return this.quests.get(questId);
  }

  completeQuest(questId: string, ctx: EngineContext): boolean {
    const def = this.questRegistry.get(questId);
    const state = this.quests.get(questId);
    if (!def || !state || state.status === "completed") return false;
    state.status = "completed";
    state.completions += 1;
    state.lastCompletedDay = absoluteDay(ctx.time.totalMinutes);
    ctx.player.statsCounters.questsCompleted += 1;
    ctx.log(`Quest Completed: ${def.name}! (${def.rewardSummary})`, "quest");
    def.onComplete?.(ctx);
    this.events.emit("questCompleted", { questId: def.id });
    return true;
  }

  private checkQuestCompletion(def: QuestDef, state: QuestState, ctx: EngineContext): void {
    if (state.status !== "active") return;
    const allDone = def.objectives.every((obj) => (state.progress[obj.id] ?? 0) >= obj.target);
    if (!allDone) return;

    if (def.manualTurnIn) {
      state.status = "ready";
      ctx.log(`Quest Ready: ${def.name}`, "quest");
      def.onReady?.(ctx);
      this.events.emit("questReady", { questId: def.id });
      return;
    }

    this.completeQuest(def.id, ctx);
  }
}
