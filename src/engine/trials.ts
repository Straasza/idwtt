import type { EventBus } from "./events.ts";
import type { Registry } from "./registry.ts";
import { evaluateRequirement, evaluateRequirementSpecs } from "./requirements.ts";
import type {
  EngineContext,
  GameEvents,
  Modifier,
  TrialCompletionRecord,
  TrialDef,
  TrialEvaluation,
  TrialTier,
} from "./types.ts";

/**
 * Deterministic tiered Trials engine (zero RNG, zero save-scumming).
 *
 * Supports two outcome modes:
 * - "cumulative": every tier with `minPct <= scorePct` unlocks (e.g., Outer Disciple Exam:
 *   50% pass, 70% starter bundle, 90% extra NPC dialogue + early skill, 100% bonus).
 * - "grade": awards the single highest tier with `minPct <= scorePct` and applies its
 *   permanent modifiers (e.g., Flawed / Mortal / Earth / Heaven Foundation).
 */
export class TrialSystem {
  constructor(
    private readonly trialRegistry: Registry<TrialDef>,
    private readonly events: EventBus<GameEvents>,
  ) {}

  evaluate(trialId: string, ctx: EngineContext): TrialEvaluation | null {
    const def = this.trialRegistry.get(trialId);
    if (!def) return null;

    const visible = def.showWhen ? evaluateRequirement(def.showWhen, ctx) : true;
    const hardCheck = evaluateRequirementSpecs(def.require, ctx);

    let score = def.basePct ?? 0;
    const factorResults = def.factors.map((f) => {
      const met = evaluateRequirement(f.req, ctx);
      if (met) score += f.weightPct;
      return { factor: f, met };
    });

    const maxPct = def.maxPct ?? 100;
    const scorePct = Math.max(0, Math.min(maxPct, Math.round(score)));

    const sortedTiers = [...def.tiers].sort((a, b) => a.minPct - b.minPct);
    const qualifiedTiers = sortedTiers.filter((t) => scorePct >= t.minPct);
    const topTier: TrialTier | null =
      qualifiedTiers.length > 0 ? qualifiedTiers[qualifiedTiers.length - 1]! : null;

    const existing = ctx.player.completedTrials[def.id] ?? null;
    const alreadyDoneAndLocked = existing !== null && !def.repeatable;
    const canAttempt =
      visible &&
      !alreadyDoneAndLocked &&
      hardCheck.passed &&
      scorePct >= def.minPassPct &&
      topTier !== null;

    return {
      trial: def,
      visible,
      canAttempt,
      scorePct,
      minPassPct: def.minPassPct,
      unmetRequired: hardCheck.unmet,
      factorResults,
      qualifiedTiers,
      topTier,
      completed: existing,
    };
  }

  attempt(trialId: string, ctx: EngineContext): TrialCompletionRecord | null {
    const evalRes = this.evaluate(trialId, ctx);
    if (!evalRes || !evalRes.canAttempt || !evalRes.topTier) return null;

    const { trial, scorePct, factorResults, qualifiedTiers, topTier } = evalRes;

    // Consume only factors marked consume: "onComplete" that actually contributed.
    for (const { factor, met } of factorResults) {
      if (!met || factor.consume !== "onComplete") continue;
      if (factor.req.kind === "hasItem") {
        ctx.removeItem(factor.req.itemId, factor.req.amount ?? 1);
      } else if (factor.req.kind === "currency" && factor.req.currencyId === "mortal") {
        ctx.spendWealth(factor.req.amount);
      }
    }

    const grantedTiers = trial.tierMode === "grade" ? [topTier] : qualifiedTiers;
    const unlockedTierIds = grantedTiers.map((t) => t.id);

    const record: TrialCompletionRecord = {
      trialId: trial.id,
      scorePct,
      gradeTierId: topTier.id,
      unlockedTierIds,
    };
    ctx.player.completedTrials[trial.id] = record;

    ctx.log(
      `Trial Completed: ${trial.name} (${scorePct}% — ${topTier.name})`,
      "perk",
    );

    for (const tier of grantedTiers) {
      tier.onGrant?.(ctx);
    }

    ctx.recalcStats();
    this.events.emit("trialCompleted", {
      trialId: trial.id,
      scorePct,
      gradeTierId: topTier.id,
      unlockedTierIds,
    });
    return record;
  }

  /** Collect permanent modifiers from all completed trial tiers (e.g., Foundation grade buffs/debuffs). */
  collectModifiers(completedTrials: Record<string, TrialCompletionRecord>): Modifier[] {
    const mods: Modifier[] = [];
    for (const [trialId, record] of Object.entries(completedTrials)) {
      const def = this.trialRegistry.get(trialId);
      if (!def) continue;
      for (const tierId of record.unlockedTierIds) {
        const tier = def.tiers.find((t) => t.id === tierId);
        if (!tier?.modifiers) continue;
        for (const m of tier.modifiers) {
          mods.push({ ...m, source: m.source ?? `trial:${trialId}:${tierId}` });
        }
      }
    }
    return mods;
  }
}
