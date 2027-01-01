import { buildStateGraph, getMoveTargetId, getStartQuestId } from "./graph.ts";
import type { ContentPack } from "./registry.ts";
import type { EffectBlock, Requirement } from "./types.ts";

export interface VerificationIssue {
  severity: "error" | "warning";
  path: string;
  message: string;
}

/**
 * Static content integrity & state-graph DAG verifier (inspired by YAIR's verifier.js).
 * Validates every Registry reference, Requirement, EffectBlock, DialogueDef, TrialDef,
 * and progression DAG acyclicity/reachability.
 */
export function verifyContentPack(pack: ContentPack): VerificationIssue[] {
  const issues: VerificationIssue[] = [];
  const err = (path: string, message: string) => issues.push({ severity: "error", path, message });
  const warn = (path: string, message: string) => issues.push({ severity: "warning", path, message });

  if (!pack.scenes.has(pack.rules.startSceneId)) {
    err("rules.startSceneId", `Start scene "${pack.rules.startSceneId}" does not exist.`);
  }
  if (!pack.scenes.has(pack.rules.respawnSceneId)) {
    err("rules.respawnSceneId", `Respawn scene "${pack.rules.respawnSceneId}" does not exist.`);
  }
  if (!pack.titles.has(pack.rules.startTitleId)) {
    err("rules.startTitleId", `Start title "${pack.rules.startTitleId}" does not exist.`);
  }
  if (!pack.weather.has(pack.rules.startWeatherId)) {
    err("rules.startWeatherId", `Start weather "${pack.rules.startWeatherId}" does not exist.`);
  }

  for (const w of pack.weather.all()) {
    for (const [season, list] of Object.entries(w.transitions)) {
      for (const tr of list) {
        if (!pack.weather.has(tr.to)) {
          err(`weather.${w.id}.${season}`, `Transition target "${tr.to}" does not exist.`);
        }
        if (tr.minMinutes > tr.maxMinutes) {
          warn(`weather.${w.id}.${season}`, `minMinutes (${tr.minMinutes}) > maxMinutes (${tr.maxMinutes}).`);
        }
      }
    }
  }

  for (const item of pack.items.all()) {
    if (item.applyEffect && !pack.effects.has(item.applyEffect.effectId)) {
      err(`items.${item.id}`, `applyEffect "${item.applyEffect.effectId}" does not exist.`);
    }
    if (item.equipSlot && item.stackable) {
      warn(`items.${item.id}`, `Equippable item is marked stackable (usually should be false).`);
    }
  }

  for (const skill of pack.skills.all()) {
    for (const ms of skill.milestones ?? []) {
      if (ms.grantTitleId && !pack.titles.has(ms.grantTitleId)) {
        err(`skills.${skill.id}.milestone.${ms.level}`, `Title "${ms.grantTitleId}" does not exist.`);
      }
    }
  }

  for (const enemy of pack.enemies.all()) {
    for (const drop of enemy.drops) {
      if (!pack.items.has(drop.itemId)) {
        err(`enemies.${enemy.id}.drops`, `Drop item "${drop.itemId}" does not exist.`);
      }
    }
  }

  for (const area of pack.areas.all()) {
    if (area.enemies.length === 0) {
      err(`areas.${area.id}`, `Area has no enemies configured.`);
    }
    for (const entry of area.enemies) {
      if (!pack.enemies.has(entry.enemyId)) {
        err(`areas.${area.id}.enemies`, `Enemy "${entry.enemyId}" does not exist.`);
      }
    }
    if (!pack.scenes.has(area.returnSceneId)) {
      err(`areas.${area.id}.returnSceneId`, `Return scene "${area.returnSceneId}" does not exist.`);
    }
    for (const drop of area.areaDrops ?? []) {
      if (!pack.items.has(drop.itemId)) {
        err(`areas.${area.id}.areaDrops`, `Area drop item "${drop.itemId}" does not exist.`);
      }
    }
  }

  for (const startItem of pack.startingItems ?? []) {
    if (!pack.items.has(startItem.itemId)) {
      err("startingItems", `Starting item "${startItem.itemId}" does not exist.`);
    }
  }

  for (const actionId of pack.startingActions ?? []) {
    if (!pack.actions.has(actionId)) {
      err("startingActions", `Starting action "${actionId}" does not exist.`);
    }
  }

  // Collect all choice IDs (enforcing global uniqueness across scenes).
  const choiceIds = new Map<string, string>();
  for (const scene of pack.scenes.all()) {
    for (const choice of scene.choices) {
      const existingScene = choiceIds.get(choice.id);
      if (existingScene) {
        err(
          `scenes.${scene.id}.choices.${choice.id}`,
          `Duplicate choice ID "${choice.id}" (already declared in scene "${existingScene}").`,
        );
      } else {
        choiceIds.set(choice.id, scene.id);
      }
    }
  }

  const checkRequirement = (r: Requirement | undefined, path: string): void => {
    if (!r) return;
    switch (r.kind) {
      case "taskDone":
        if (!choiceIds.has(r.taskId)) {
          err(path, `Requirement references unknown taskId "${r.taskId}".`);
        }
        break;
      case "questStatus":
      case "questDailyAvailable":
        if (!pack.quests.has(r.questId)) {
          err(path, `Requirement references unknown questId "${r.questId}".`);
        }
        break;
      case "dialogueSeen":
        if (!pack.dialogues.has(r.dialogueId)) {
          err(path, `Requirement references unknown dialogueId "${r.dialogueId}".`);
        }
        break;
      case "trialCompleted": {
        const trial = pack.trials.get(r.trialId);
        if (!trial) {
          err(path, `Requirement references unknown trialId "${r.trialId}".`);
        } else if (r.tierId && !trial.tiers.some((t) => t.id === r.tierId)) {
          err(path, `Requirement references unknown tierId "${r.tierId}" on trial "${r.trialId}".`);
        }
        break;
      }
      case "skillLevel":
        if (!pack.skills.has(r.skillId)) {
          err(path, `Requirement references unknown skillId "${r.skillId}".`);
        }
        break;
      case "enemyDefeated":
        if (!pack.enemies.has(r.enemyId)) {
          err(path, `Requirement references unknown enemyId "${r.enemyId}".`);
        }
        break;
      case "areaCleared":
        if (!pack.areas.has(r.areaId)) {
          err(path, `Requirement references unknown areaId "${r.areaId}".`);
        }
        break;
      case "hasItem":
      case "itemEquipped":
        if (!pack.items.has(r.itemId)) {
          err(path, `Requirement references unknown itemId "${r.itemId}".`);
        }
        break;
      case "all":
      case "any":
        for (const child of r.reqs) checkRequirement(child, path);
        break;
      case "not":
        checkRequirement(r.req, path);
        break;
      case "flag":
      case "currency":
      case "custom":
        break;
    }
  };

  const checkEffects = (effects: EffectBlock | undefined, path: string): void => {
    if (!effects) return;
    const moveId = getMoveTargetId(effects);
    if (moveId && !pack.scenes.has(moveId)) {
      err(`${path}.moveToScene`, `Scene "${moveId}" does not exist.`);
    }
    for (const spec of effects.giveItems ?? []) {
      if (!pack.items.has(spec.itemId)) {
        err(`${path}.giveItems`, `Item "${spec.itemId}" does not exist.`);
      }
    }
    for (const spec of effects.removeItems ?? []) {
      if (!pack.items.has(spec.itemId)) {
        err(`${path}.removeItems`, `Item "${spec.itemId}" does not exist.`);
      }
    }
    const startQ = getStartQuestId(effects);
    if (startQ && !pack.quests.has(startQ)) {
      err(`${path}.startQuest`, `Quest "${startQ}" does not exist.`);
    }
    if (effects.completeQuest && !pack.quests.has(effects.completeQuest)) {
      err(`${path}.completeQuest`, `Quest "${effects.completeQuest}" does not exist.`);
    }
    if (effects.enterArea && !pack.areas.has(effects.enterArea)) {
      err(`${path}.enterArea`, `Area "${effects.enterArea}" does not exist.`);
    }
    if (effects.openDialogue && !pack.dialogues.has(effects.openDialogue)) {
      err(`${path}.openDialogue`, `Dialogue "${effects.openDialogue}" does not exist.`);
    }
    if (effects.attemptTrial && !pack.trials.has(effects.attemptTrial)) {
      err(`${path}.attemptTrial`, `Trial "${effects.attemptTrial}" does not exist.`);
    }
    if (effects.unlockAction && !pack.actions.has(effects.unlockAction)) {
      err(`${path}.unlockAction`, `Action "${effects.unlockAction}" does not exist.`);
    }
    for (const sk of effects.unlockSkills ?? []) {
      if (!pack.skills.has(sk.skillId)) {
        err(`${path}.unlockSkills`, `Skill "${sk.skillId}" does not exist.`);
      }
    }
  };

  // Validate Scene choices (requirements + executable effects) and Scene shops
  const shopIds = new Set<string>();
  for (const scene of pack.scenes.all()) {
    if (scene.shop) {
      if (shopIds.has(scene.shop.id)) {
        err(`scenes.${scene.id}.shop`, `Duplicate shop ID "${scene.shop.id}".`);
      }
      shopIds.add(scene.shop.id);
      const seenItems = new Set<string>();
      for (const entry of scene.shop.items) {
        const entryPath = `scenes.${scene.id}.shop.${entry.itemId}`;
        if (!pack.items.has(entry.itemId)) {
          err(entryPath, `Shop item "${entry.itemId}" does not exist.`);
        }
        if (seenItems.has(entry.itemId)) {
          err(entryPath, `Duplicate shop item "${entry.itemId}" in shop "${scene.shop.id}".`);
        }
        seenItems.add(entry.itemId);
        if (entry.price < 0) {
          err(entryPath, `Shop item price (${entry.price}) cannot be negative.`);
        }
        checkRequirement(entry.showWhen, `${entryPath}.showWhen`);
      }
    }
    for (const choice of scene.choices) {
      const basePath = `scenes.${scene.id}.choices.${choice.id}`;
      checkRequirement(choice.showWhen, `${basePath}.showWhen`);
      checkRequirement(choice.hideWhen, `${basePath}.hideWhen`);
      for (const spec of choice.require ?? []) {
        checkRequirement(spec.req, `${basePath}.require`);
      }
      checkEffects(choice.effects, `${basePath}.effects`);
    }
  }

  // Validate DialogueDefs (variants, options, requirements, executable effects)
  for (const dialogue of pack.dialogues.all()) {
    const basePath = `dialogues.${dialogue.id}`;
    if (
      !dialogue.dynamicLines &&
      (!dialogue.lines || dialogue.lines.length === 0) &&
      (!dialogue.variants || dialogue.variants.length === 0)
    ) {
      warn(basePath, `Dialogue "${dialogue.id}" defines no lines, variants, or dynamicLines.`);
    }
    for (let i = 0; i < (dialogue.variants?.length ?? 0); i++) {
      checkRequirement(dialogue.variants![i]!.when, `${basePath}.variants[${i}].when`);
    }
    const optIds = new Set<string>();
    for (const opt of dialogue.options ?? []) {
      const optPath = `${basePath}.options.${opt.id}`;
      if (optIds.has(opt.id)) {
        err(optPath, `Duplicate option ID "${opt.id}" inside dialogue "${dialogue.id}".`);
      }
      optIds.add(opt.id);
      checkRequirement(opt.showWhen, `${optPath}.showWhen`);
      checkRequirement(opt.hideWhen, `${optPath}.hideWhen`);
      for (const spec of opt.require ?? []) {
        checkRequirement(spec.req, `${optPath}.require`);
      }
      checkEffects(opt.effects, `${optPath}.effects`);
    }
  }

  // Validate Trials (requirements, factors, deterministic passability, tier uniqueness)
  for (const trial of pack.trials.all()) {
    const basePath = `trials.${trial.id}`;
    checkRequirement(trial.showWhen, `${basePath}.showWhen`);
    for (const spec of trial.require ?? []) {
      checkRequirement(spec.req, `${basePath}.require`);
    }

    const factorIds = new Set<string>();
    let maxPossible = trial.basePct ?? 0;
    for (const factor of trial.factors) {
      if (factorIds.has(factor.id)) {
        err(`${basePath}.factors.${factor.id}`, `Duplicate factor ID "${factor.id}".`);
      }
      factorIds.add(factor.id);
      if (factor.weightPct > 0) maxPossible += factor.weightPct;
      checkRequirement(factor.req, `${basePath}.factors.${factor.id}`);
    }

    const maxCap = trial.maxPct ?? 100;
    if (trial.minPassPct < 0 || trial.minPassPct > maxCap) {
      err(`${basePath}.minPassPct`, `minPassPct (${trial.minPassPct}) must be between 0 and ${maxCap}.`);
    }
    if (Math.min(maxCap, maxPossible) < trial.minPassPct) {
      err(
        `${basePath}`,
        `Trial is impossible to pass: max achievable score (${Math.min(maxCap, maxPossible)}%) < minPassPct (${trial.minPassPct}%).`,
      );
    }

    if (trial.tiers.length === 0) {
      err(`${basePath}.tiers`, `Trial has no outcome tiers configured.`);
    }
    const tierIds = new Set<string>();
    for (const tier of trial.tiers) {
      if (tierIds.has(tier.id)) {
        err(`${basePath}.tiers.${tier.id}`, `Duplicate tier ID "${tier.id}".`);
      }
      tierIds.add(tier.id);
      if (tier.minPct > Math.min(maxCap, maxPossible)) {
        warn(
          `${basePath}.tiers.${tier.id}`,
          `Tier "${tier.name}" requires ${tier.minPct}% but max achievable score is ${Math.min(maxCap, maxPossible)}%.`,
        );
      }
    }
    if (trial.tiers.length > 0 && !trial.tiers.some((t) => t.minPct <= trial.minPassPct)) {
      err(
        `${basePath}.tiers`,
        `No tier has minPct <= minPassPct (${trial.minPassPct}%), so passing at minimum % yields no tier.`,
      );
    }
  }

  // Validate declared graphHooks
  for (const hook of pack.graphHooks ?? []) {
    const checkEndpoint = (kind: string, id: string, role: "from" | "to") => {
      const ok =
        (kind === "scene" && pack.scenes.has(id)) ||
        (kind === "task" && choiceIds.has(id)) ||
        (kind === "quest" && pack.quests.has(id)) ||
        (kind === "trial" && pack.trials.has(id)) ||
        (kind === "area" && pack.areas.has(id)) ||
        (kind === "item" && pack.items.has(id)) ||
        (kind === "dialogue" && pack.dialogues.has(id));
      if (!ok) {
        err(`graphHooks.${role}`, `Graph hook references unknown ${kind} "${id}".`);
      }
    };
    checkEndpoint(hook.fromKind, hook.fromId, "from");
    checkEndpoint(hook.toKind, hook.toId, "to");
  }

  // Validate state-graph DAG acyclicity & scene reachability
  const graph = buildStateGraph(pack);
  for (const cyc of graph.cycles) {
    err("stateGraph.cycle", `Progression DAG cycle detected: ${cyc.join(" -> ")}`);
  }
  for (const sceneId of graph.unreachableSceneIds) {
    warn(
      `stateGraph.reachability.${sceneId}`,
      `Scene "${sceneId}" is not reachable from startSceneId "${pack.rules.startSceneId}".`,
    );
  }

  return issues;
}
