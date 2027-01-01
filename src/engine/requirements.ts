import type { EngineContext, Requirement, RequirementSpec } from "./types.ts";

/**
 * Concise builder helpers for authoring readable declarative Requirements in `src/content/`.
 */
export const req = {
  taskDone: (taskId: string, count = 1): Requirement => ({ kind: "taskDone", taskId, count }),
  questActive: (questId: string): Requirement => ({ kind: "questStatus", questId, status: "active" }),
  questReady: (questId: string): Requirement => ({ kind: "questStatus", questId, status: "ready" }),
  questDone: (questId: string): Requirement => ({ kind: "questStatus", questId, status: "completed" }),
  questDailyAvailable: (questId: string): Requirement => ({ kind: "questDailyAvailable", questId }),
  dialogueSeen: (dialogueId: string): Requirement => ({ kind: "dialogueSeen", dialogueId }),
  trialPassed: (trialId: string, minTierId?: string): Requirement => ({
    kind: "trialCompleted",
    trialId,
    ...(minTierId ? { tierId: minTierId } : {}),
  }),
  skillLevel: (skillId: string, level: number): Requirement => ({ kind: "skillLevel", skillId, level }),
  enemyDefeated: (enemyId: string, count = 1): Requirement => ({ kind: "enemyDefeated", enemyId, count }),
  areaCleared: (areaId: string): Requirement => ({ kind: "areaCleared", areaId }),
  flag: (key: string, value: boolean | number | string = true): Requirement => ({ kind: "flag", key, value }),
  hasItem: (itemId: string, amount = 1): Requirement => ({ kind: "hasItem", itemId, amount }),
  itemEquipped: (itemId: string): Requirement => ({ kind: "itemEquipped", itemId }),
  wealth: (amount: number): Requirement => ({ kind: "currency", currencyId: "mortal", amount }),
  all: (...reqs: Requirement[]): Requirement => ({ kind: "all", reqs }),
  any: (...reqs: Requirement[]): Requirement => ({ kind: "any", reqs }),
  not: (inner: Requirement): Requirement => ({ kind: "not", req: inner }),
  custom: (
    label: string,
    test: (ctx: EngineContext) => boolean,
    graphDeps?: string[],
  ): Requirement => ({ kind: "custom", label, test, ...(graphDeps ? { graphDeps } : {}) }),
};

export function evaluateRequirement(r: Requirement, ctx: EngineContext): boolean {
  switch (r.kind) {
    case "taskDone":
      return (ctx.player.completedTasks[r.taskId] ?? 0) >= (r.count ?? 1);
    case "questStatus": {
      const q = ctx.getQuestState(r.questId);
      if (!q) return false;
      if (r.status === "completed") return q.status === "completed" || q.completions >= 1;
      return q.status === r.status;
    }
    case "questDailyAvailable":
      return ctx.isDailyQuestAvailable(r.questId);
    case "dialogueSeen":
      return ctx.player.seenDialogues.includes(r.dialogueId);
    case "trialCompleted": {
      const rec = ctx.player.completedTrials[r.trialId];
      if (!rec) return false;
      if (!r.tierId) return true;
      return rec.gradeTierId === r.tierId || rec.unlockedTierIds.includes(r.tierId);
    }
    case "skillLevel":
      return ctx.getSkillLevel(r.skillId) >= r.level;
    case "enemyDefeated":
      return (ctx.player.statsCounters.killsByEnemy[r.enemyId] ?? 0) >= (r.count ?? 1);
    case "areaCleared":
      return (ctx.player.completedTasks[`__area:${r.areaId}`] ?? 0) >= 1;
    case "flag": {
      const actual = ctx.player.flags[r.key];
      return r.value === undefined ? Boolean(actual) : actual === r.value;
    }
    case "hasItem":
      return ctx.hasItem(r.itemId, r.amount ?? 1);
    case "itemEquipped":
      return ctx.isItemEquipped(r.itemId);
    case "currency":
      if (r.currencyId === "mortal") return ctx.player.wealth >= r.amount;
      return false;
    case "all":
      return r.reqs.every((child) => evaluateRequirement(child, ctx));
    case "any":
      return r.reqs.some((child) => evaluateRequirement(child, ctx));
    case "not":
      return !evaluateRequirement(r.req, ctx);
    case "custom":
      return r.test(ctx);
  }
}

export function evaluateRequirementSpecs(
  specs: readonly RequirementSpec[] | undefined,
  ctx: EngineContext,
): { passed: boolean; unmet: RequirementSpec[] } {
  if (!specs || specs.length === 0) return { passed: true, unmet: [] };
  const unmet = specs.filter((s) => !evaluateRequirement(s.req, ctx));
  return { passed: unmet.length === 0, unmet };
}

export interface RequirementNameResolver {
  itemName: (id: string) => string;
  skillName: (id: string) => string;
  questName: (id: string) => string;
  enemyName: (id: string) => string;
  areaName: (id: string) => string;
  trialName: (id: string) => string;
}

/** Human-readable player-facing label honoring disclosure mode (explicit / masked / hidden). */
export function formatRequirementSpec(
  spec: RequirementSpec,
  names: RequirementNameResolver,
): string | null {
  if (spec.display === "hidden") return null;
  if (spec.display === "masked") return spec.label ?? "Locked";
  if (spec.label) return spec.label;
  return describeRequirement(spec.req, names);
}

export function describeRequirement(r: Requirement, names: RequirementNameResolver): string {
  switch (r.kind) {
    case "taskDone":
      return r.count && r.count > 1 ? `Complete ${r.taskId} (${r.count}x)` : `Complete ${r.taskId}`;
    case "questStatus":
      return `${
        r.status === "completed" ? "Complete" : r.status === "ready" ? "Finish" : "Start"
      } '${names.questName(r.questId)}'`;
    case "questDailyAvailable":
      return `Daily available: '${names.questName(r.questId)}'`;
    case "dialogueSeen":
      return `Heard '${r.dialogueId}'`;
    case "trialCompleted":
      return r.tierId
        ? `Pass ${names.trialName(r.trialId)} (${r.tierId})`
        : `Pass ${names.trialName(r.trialId)}`;
    case "skillLevel":
      return `${names.skillName(r.skillId)} Lv.${r.level}`;
    case "enemyDefeated":
      return `Defeat ${names.enemyName(r.enemyId)}${r.count && r.count > 1 ? ` (${r.count}x)` : ""}`;
    case "areaCleared":
      return `Clear ${names.areaName(r.areaId)}`;
    case "flag":
      return r.key;
    case "hasItem":
      return `${names.itemName(r.itemId)}${r.amount && r.amount > 1 ? ` x${r.amount}` : ""}`;
    case "itemEquipped":
      return `Equip ${names.itemName(r.itemId)}`;
    case "currency":
      return `${r.amount} ${r.currencyId === "mortal" ? "copper" : r.currencyId}`;
    case "all":
      return r.reqs.map((c) => describeRequirement(c, names)).join(" & ");
    case "any":
      return r.reqs.map((c) => describeRequirement(c, names)).join(" or ");
    case "not":
      return `Not (${describeRequirement(r.req, names)})`;
    case "custom":
      return r.label;
  }
}

export interface RequirementDependency {
  kind:
    | "task"
    | "quest"
    | "dialogue"
    | "trial"
    | "skill"
    | "enemy"
    | "area"
    | "item"
    | "currency"
    | "flag"
    | "custom";
  id: string;
  /** True for irreversible progression edges (DAG backbone); false for reversible live conditions. */
  monotonic: boolean;
  label?: string;
}

/**
 * Static dependency extractor shared by `verifier.ts` and the dev graph visualizer.
 * Ignores negated (`not`) branches for monotonic DAG edges so `hideWhen` / exclusion guards
 * don't create false cycles.
 */
export function extractRequirementDeps(
  r: Requirement | undefined,
  negated = false,
): RequirementDependency[] {
  if (!r) return [];
  switch (r.kind) {
    case "taskDone":
      return [{ kind: "task", id: r.taskId, monotonic: !negated }];
    case "questStatus":
      return [{ kind: "quest", id: r.questId, monotonic: !negated }];
    case "questDailyAvailable":
      return [{ kind: "quest", id: r.questId, monotonic: false, label: "new day" }];
    case "dialogueSeen":
      return [{ kind: "dialogue", id: r.dialogueId, monotonic: !negated }];
    case "trialCompleted":
      return [{ kind: "trial", id: r.trialId, monotonic: !negated }];
    case "skillLevel":
      return [{ kind: "skill", id: r.skillId, monotonic: !negated, label: `Lv.${r.level}` }];
    case "enemyDefeated":
      return [{ kind: "enemy", id: r.enemyId, monotonic: !negated, label: `${r.count ?? 1}x` }];
    case "areaCleared":
      return [{ kind: "area", id: r.areaId, monotonic: !negated }];
    case "flag":
      return [{ kind: "flag", id: r.key, monotonic: false }];
    case "hasItem":
      return [{ kind: "item", id: r.itemId, monotonic: false, label: `has x${r.amount ?? 1}` }];
    case "itemEquipped":
      return [{ kind: "item", id: r.itemId, monotonic: false, label: "equipped" }];
    case "currency":
      return [{ kind: "currency", id: r.currencyId, monotonic: false, label: `${r.amount}` }];
    case "all":
    case "any":
      return r.reqs.flatMap((child) => extractRequirementDeps(child, negated));
    case "not":
      return extractRequirementDeps(r.req, !negated);
    case "custom":
      return (r.graphDeps ?? []).map((depId) => ({
        kind: "custom" as const,
        id: depId,
        monotonic: !negated,
        label: r.label,
      }));
  }
}
