import type { Modifier, ModifierTarget } from "./types.ts";

interface ModifierTotals {
  flat: number;
  addPct: number;
  mult: number;
}

/**
 * Aggregates modifiers from skills, milestones, titles, gear, active actions,
 * and status effects into a clean, inspectable calculation:
 *
 *   final = (base + flat) * (1 + addPct) * mult
 *
 * Because modifiers are recomputed from sources on every stat recalc,
 * adding/removing bonuses never drifts or leaks stale mutations.
 */
export class ModifierPipeline {
  private totals = new Map<ModifierTarget, ModifierTotals>();

  clear(): void {
    this.totals.clear();
  }

  add(mod: Modifier): void {
    let bucket = this.totals.get(mod.target);
    if (!bucket) {
      bucket = { flat: 0, addPct: 0, mult: 1 };
      this.totals.set(mod.target, bucket);
    }
    if (mod.flat !== undefined) bucket.flat += mod.flat;
    if (mod.addPct !== undefined) bucket.addPct += mod.addPct;
    if (mod.mult !== undefined) bucket.mult *= mod.mult;
  }

  addAll(mods: readonly Modifier[] | undefined): void {
    if (!mods) return;
    for (const mod of mods) {
      this.add(mod);
    }
  }

  apply(target: ModifierTarget, baseValue: number): number {
    const bucket = this.totals.get(target);
    if (!bucket) return baseValue;
    return (baseValue + bucket.flat) * (1 + bucket.addPct) * bucket.mult;
  }

  getFlat(target: ModifierTarget): number {
    return this.totals.get(target)?.flat ?? 0;
  }

  getAddPct(target: ModifierTarget): number {
    return this.totals.get(target)?.addPct ?? 0;
  }

  getMult(target: ModifierTarget): number {
    return this.totals.get(target)?.mult ?? 1;
  }
}
