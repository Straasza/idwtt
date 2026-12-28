import type { Registry } from "./registry.ts";
import type { ActiveEffect, EngineContext, Modifier, StatusEffectDef } from "./types.ts";

/**
 * Timed status effects (buffs & debuffs) on the player.
 */
export class EffectSystem {
  readonly active: ActiveEffect[] = [];

  constructor(private readonly effectRegistry: Registry<StatusEffectDef>) {}

  reset(): void {
    this.active.length = 0;
  }

  load(saved: ActiveEffect[]): void {
    this.active.length = 0;
    for (const eff of saved) {
      if (this.effectRegistry.has(eff.effectId) && eff.remainingTicks > 0) {
        this.active.push({ ...eff });
      }
    }
  }

  has(effectId: string): boolean {
    return this.active.some((e) => e.effectId === effectId);
  }

  apply(effectId: string, durationTicks: number, magnitude = 1, ctx: EngineContext): void {
    const def = this.effectRegistry.get(effectId);
    if (!def || durationTicks <= 0) return;

    const existing = this.active.find((e) => e.effectId === effectId);
    if (existing) {
      existing.remainingTicks = Math.max(existing.remainingTicks, durationTicks);
      existing.magnitude = Math.max(existing.magnitude, magnitude);
    } else {
      this.active.push({ effectId, remainingTicks: durationTicks, magnitude });
      ctx.log(`Status gained: ${def.name}`, def.kind === "debuff" ? "warning" : "info");
    }
    ctx.recalcStats();
  }

  remove(effectId: string, ctx: EngineContext): void {
    const idx = this.active.findIndex((e) => e.effectId === effectId);
    if (idx === -1) return;
    const [removed] = this.active.splice(idx, 1);
    const def = removed ? this.effectRegistry.get(removed.effectId) : undefined;
    if (def && removed) {
      def.onExpire?.(ctx, removed);
    }
    ctx.recalcStats();
  }

  clearAll(ctx: EngineContext): void {
    if (this.active.length === 0) return;
    const copy = [...this.active];
    this.active.length = 0;
    for (const item of copy) {
      this.effectRegistry.get(item.effectId)?.onExpire?.(ctx, item);
    }
    ctx.recalcStats();
  }

  tick(ctx: EngineContext): void {
    if (this.active.length === 0) return;
    let expiredAny = false;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const entry = this.active[i]!;
      const def = this.effectRegistry.get(entry.effectId);
      def?.onTick?.(ctx, entry);
      entry.remainingTicks -= 1;
      if (entry.remainingTicks <= 0) {
        this.active.splice(i, 1);
        def?.onExpire?.(ctx, entry);
        expiredAny = true;
      }
    }
    if (expiredAny) {
      ctx.recalcStats();
    }
  }

  collectModifiers(): Modifier[] {
    const mods: Modifier[] = [];
    for (const entry of this.active) {
      const def = this.effectRegistry.get(entry.effectId);
      if (def?.modifiers) {
        for (const m of def.modifiers(entry)) {
          mods.push({ ...m, source: m.source ?? `effect:${def.id}` });
        }
      }
    }
    return mods;
  }
}
