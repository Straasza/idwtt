import type { EventBus } from "./events.ts";
import type { Registry } from "./registry.ts";
import type {
  EngineContext,
  EngineRules,
  GameEvents,
  Modifier,
  SkillDef,
  SkillState,
} from "./types.ts";

/**
 * Skill progression & event-hook engine.
 *
 * Key design features:
 * 1. Skills store `totalXp` and recompute level/currentXp from it on load,
 *    so tuning XP curves later never breaks existing saves.
 * 2. Skills attach declarative event hooks (attack, idleTick, itemUsed, etc.)
 *    so core engine systems never hardcode skill IDs.
 * 3. Skill level bonuses and milestone perks flow through the ModifierPipeline.
 */
export class SkillSystem {
  private states = new Map<string, SkillState>();
  private unsubscribers: Array<() => void> = [];

  constructor(
    private readonly skillRegistry: Registry<SkillDef>,
    private readonly rules: EngineRules,
    private readonly events: EventBus<GameEvents>,
  ) {
    this.reset();
  }

  reset(): void {
    this.states.clear();
    for (const def of this.skillRegistry.all()) {
      const xpToNext = this.xpRequired(def, 0);
      this.states.set(def.id, {
        id: def.id,
        totalXp: 0,
        level: 0,
        currentXp: 0,
        xpToNext,
        xpMultiplier: 1,
        unlocked: false,
        claimedMilestones: [],
      });
    }
  }

  /** Subscribe all declarative skill XP hooks to the event bus. */
  bindHooks(ctx: EngineContext): void {
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers = [];

    for (const def of this.skillRegistry.all()) {
      if (!def.hooks || def.hooks.length === 0) continue;
      for (const hook of def.hooks) {
        const unsub = this.events.on(hook.event, (payload) => {
          const state = this.states.get(def.id);
          if (!state) return;
          const amount = hook.xp(payload, ctx, state);
          if (amount > 0) {
            this.grantXp(def.id, amount, true, ctx);
          }
        });
        this.unsubscribers.push(unsub);
      }
    }
  }

  getState(skillId: string): SkillState | undefined {
    return this.states.get(skillId);
  }

  getLevel(skillId: string): number {
    return this.states.get(skillId)?.level ?? 0;
  }

  getAllStates(): SkillState[] {
    return [...this.states.values()];
  }

  getUnlockedStates(): SkillState[] {
    return [...this.states.values()].filter((s) => s.unlocked);
  }

  /** Restore saved skill progress by re-deriving levels from totalXp. */
  loadSaved(
    saved: Record<string, { totalXp: number; xpMultiplier: number; claimedMilestones: number[] }>,
  ): void {
    this.reset();
    for (const [id, data] of Object.entries(saved)) {
      const def = this.skillRegistry.get(id);
      const state = this.states.get(id);
      if (!def || !state) continue;

      state.totalXp = Math.max(0, data.totalXp);
      state.xpMultiplier = data.xpMultiplier > 0 ? data.xpMultiplier : 1;
      state.claimedMilestones = [...new Set(data.claimedMilestones ?? [])];
      this.recomputeLevelFromTotalXp(def, state);
      const unlockThreshold = def.unlockAtLevel ?? 1;
      state.unlocked = state.level >= unlockThreshold;
    }
  }

  exportSave(): Record<string, { totalXp: number; xpMultiplier: number; claimedMilestones: number[] }> {
    const out: Record<string, { totalXp: number; xpMultiplier: number; claimedMilestones: number[] }> = {};
    for (const [id, s] of this.states.entries()) {
      if (s.totalXp > 0 || s.claimedMilestones.length > 0 || s.xpMultiplier !== 1) {
        out[id] = {
          totalXp: s.totalXp,
          xpMultiplier: s.xpMultiplier,
          claimedMilestones: [...s.claimedMilestones],
        };
      }
    }
    return out;
  }

  grantXp(
    skillId: string,
    rawAmount: number,
    applyMultiplier: boolean,
    ctx: EngineContext,
    globalSkillXpMult = 1,
  ): void {
    if (rawAmount <= 0) return;
    const def = this.skillRegistry.get(skillId);
    const state = this.states.get(skillId);
    if (!def || !state) return;

    const gained = applyMultiplier
      ? rawAmount * state.xpMultiplier * globalSkillXpMult
      : rawAmount;
    if (gained <= 0) return;

    const prevLevel = state.level;
    state.totalXp += gained;
    this.recomputeLevelFromTotalXp(def, state);

    if (state.level > prevLevel) {
      const levelsDelta = state.level - prevLevel;
      ctx.player.statsCounters.totalSkillLevels += levelsDelta;

      const unlockThreshold = def.unlockAtLevel ?? 1;
      const displayName = def.fullName ?? def.name;

      if (!state.unlocked && state.level >= unlockThreshold) {
        state.unlocked = true;
        ctx.log(`New Skill Unlocked: "${displayName}" (Lv.${state.level})`, "skill");
        this.events.emit("skillUnlocked", { skillId: def.id });
      } else if (state.unlocked) {
        ctx.log(`Skill "${displayName}" leveled up to ${state.level}!`, "skill");
      }

      this.events.emit("skillLeveledUp", { skillId: def.id, level: state.level });

      // Trigger any newly reached milestones.
      if (def.milestones) {
        for (const milestone of def.milestones) {
          if (state.level >= milestone.level && !state.claimedMilestones.includes(milestone.level)) {
            state.claimedMilestones.push(milestone.level);
            ctx.log(
              `Skill Perk Unlocked (${def.name} Lv.${milestone.level}): ${milestone.description}`,
              "perk",
            );
            if (milestone.grantTitleId) {
              ctx.grantTitle(milestone.grantTitleId);
            }
            milestone.onUnlock?.(ctx);
            this.events.emit("skillMilestoneUnlocked", {
              skillId: def.id,
              level: milestone.level,
              description: milestone.description,
            });
          }
        }
      }

      ctx.recalcStats();
    }
  }

  /** Collect all continuous level bonuses and unlocked milestone modifiers across all skills. */
  collectModifiers(ctx: EngineContext): Modifier[] {
    const mods: Modifier[] = [];
    for (const def of this.skillRegistry.all()) {
      const state = this.states.get(def.id);
      if (!state || state.level <= 0) continue;

      if (def.getModifiers) {
        for (const m of def.getModifiers(state.level, ctx)) {
          mods.push({ ...m, source: m.source ?? `skill:${def.id}` });
        }
      }

      if (def.milestones) {
        for (const milestone of def.milestones) {
          if (milestone.modifiers && state.claimedMilestones.includes(milestone.level)) {
            for (const m of milestone.modifiers) {
              mods.push({ ...m, source: m.source ?? `milestone:${def.id}:${milestone.level}` });
            }
          }
        }
      }
    }
    return mods;
  }

  private xpRequired(def: SkillDef, level: number): number {
    return def.xpForNextLevel ? def.xpForNextLevel(level) : this.rules.skillExpForNextLevel(level);
  }

  private recomputeLevelFromTotalXp(def: SkillDef, state: SkillState): void {
    let remaining = state.totalXp;
    let level = 0;
    let needed = this.xpRequired(def, 0);
    while (remaining >= needed) {
      remaining -= needed;
      level += 1;
      needed = this.xpRequired(def, level);
    }
    state.level = level;
    state.currentXp = remaining;
    state.xpToNext = needed;
  }
}
