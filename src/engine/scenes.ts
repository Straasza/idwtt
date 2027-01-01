import type { EventBus } from "./events.ts";
import type { Registry } from "./registry.ts";
import type { EngineContext, GameEvents, QuestDef, QuestState, SceneDef } from "./types.ts";

/**
 * Manages scenes/locations and declarative event-driven quests.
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
      });
    }
  }

  exportQuests(): Record<string, QuestState> {
    const out: Record<string, QuestState> = {};
    for (const [id, state] of this.quests.entries()) {
      out[id] = { id, status: state.status, progress: { ...state.progress } };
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

  startQuest(
    questId: string,
    ctx: EngineContext,
    initialProgress?: Record<string, number>,
  ): boolean {
    const def = this.questRegistry.get(questId);
    if (!def) return false;
    if (this.quests.has(questId)) return false;

    const progress: Record<string, number> = {};
    for (const obj of def.objectives) {
      const initVal = initialProgress?.[obj.id] ?? 0;
      progress[obj.id] = Math.max(0, Math.min(obj.target, initVal));
    }

    this.quests.set(questId, {
      id: questId,
      status: "active",
      progress,
    });
    ctx.log(`Quest Started: ${def.name}`, "quest");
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
