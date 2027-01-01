import type { ContentPack } from "./registry.ts";
import {
  describeRequirement,
  extractRequirementDeps,
  type RequirementNameResolver,
} from "./requirements.ts";
import type {
  DialogueDef,
  EffectBlock,
  Requirement,
  RequirementSpec,
  SceneChoice,
  SceneDef,
} from "./types.ts";

export type GraphNodeKind =
  | "scene"
  | "task_finite"
  | "task_loop"
  | "dialogue"
  | "quest"
  | "trial"
  | "area"
  | "item"
  | "condition";

export type GraphEdgeKind =
  | "contains"
  | "prereq"
  | "live_req"
  | "produces"
  | "unlocks_scene"
  | "travel"
  | "trial_factor"
  | "hook";

export interface StateGraphNode {
  id: string;
  kind: GraphNodeKind;
  rawId: string;
  label: string;
  subtitle?: string;
  group: string;
  sceneId?: string;
  areaName?: string;
  cosmetic?: boolean;
  unreachable?: boolean;
  inCycle?: boolean;
  details: string[];
}

export interface StateGraphEdge {
  id: string;
  from: string;
  to: string;
  kind: GraphEdgeKind;
  label?: string;
  /** True for irreversible progression DAG edges; false for reversible/live/travel/hook edges. */
  monotonic: boolean;
  dashed: boolean;
  /** Broken target reference (for visualizer highlighting). */
  broken?: boolean;
}

export interface StateGraph {
  nodes: StateGraphNode[];
  edges: StateGraphEdge[];
  cycles: string[][];
  unreachableSceneIds: string[];
}

function makeNameResolver(pack: ContentPack): RequirementNameResolver {
  return {
    itemName: (id) => pack.items.get(id)?.name ?? id,
    skillName: (id) => pack.skills.get(id)?.name ?? id,
    questName: (id) => pack.quests.get(id)?.name ?? id,
    enemyName: (id) => pack.enemies.get(id)?.name ?? id,
    areaName: (id) => pack.areas.get(id)?.name ?? id,
    trialName: (id) => pack.trials.get(id)?.name ?? id,
  };
}

function staticSceneLabel(scene: SceneDef): string {
  if (scene.graphLabel) return scene.graphLabel;
  if (typeof scene.locationName === "string") return scene.locationName;
  return scene.id;
}

function staticAreaLabel(scene: SceneDef): string {
  return typeof scene.areaName === "string" ? scene.areaName : "Dynamic Area";
}

function staticChoiceLabel(choice: SceneChoice): string {
  if (choice.graphLabel) return choice.graphLabel;
  return typeof choice.label === "string" ? choice.label : choice.id;
}

export function getMoveTargetId(effects: EffectBlock | undefined): string | undefined {
  if (!effects?.moveToScene) return undefined;
  return typeof effects.moveToScene === "string"
    ? effects.moveToScene
    : effects.moveToScene.sceneId;
}

export function getStartQuestId(effects: EffectBlock | undefined): string | undefined {
  if (!effects?.startQuest) return undefined;
  return typeof effects.startQuest === "string"
    ? effects.startQuest
    : effects.startQuest.questId;
}

export function nodeIdFor(
  kind:
    | "scene"
    | "task"
    | "dialogue"
    | "quest"
    | "trial"
    | "area"
    | "item"
    | "skill"
    | "enemy"
    | "currency"
    | "flag"
    | "custom",
  rawId: string,
): string {
  switch (kind) {
    case "scene":
      return `scene:${rawId}`;
    case "task":
      return `task:${rawId}`;
    case "dialogue":
      return `dialogue:${rawId}`;
    case "quest":
      return `quest:${rawId}`;
    case "trial":
      return `trial:${rawId}`;
    case "area":
      return `area:${rawId}`;
    case "item":
      return `item:${rawId}`;
    case "skill":
    case "enemy":
    case "currency":
    case "flag":
    case "custom":
      return `cond:${kind}:${rawId}`;
  }
}

/**
 * Extracts the unified static State Graph directly from a ContentPack's executable
 * `SceneDef`, `DialogueDef`, `EffectBlock`, `QuestDef`, and `TrialDef` definitions.
 * Shared by `verifier.ts` (cycle & reachability checks) and `scripts/build_graph.ts`.
 */
export function buildStateGraph(pack: ContentPack): StateGraph {
  const names = makeNameResolver(pack);
  const nodeMap = new Map<string, StateGraphNode>();
  const edges: StateGraphEdge[] = [];
  const edgeKeys = new Set<string>();

  const addNode = (node: StateGraphNode): void => {
    if (!nodeMap.has(node.id)) {
      nodeMap.set(node.id, node);
    }
  };

  const addEdge = (
    from: string,
    to: string,
    kind: GraphEdgeKind,
    opts: { label?: string; monotonic: boolean; dashed: boolean; broken?: boolean },
  ): void => {
    const key = `${from}|${to}|${kind}|${opts.label ?? ""}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({
      id: `e${edges.length + 1}`,
      from,
      to,
      kind,
      ...(opts.label ? { label: opts.label } : {}),
      monotonic: opts.monotonic,
      dashed: opts.dashed,
      ...(opts.broken ? { broken: true } : {}),
    });
  };

  const ensureConditionOrItemNode = (
    depKind:
      | "item"
      | "skill"
      | "enemy"
      | "currency"
      | "flag"
      | "custom"
      | "area"
      | "quest"
      | "trial"
      | "dialogue"
      | "task",
    rawId: string,
    group: string,
  ): string => {
    const nid = nodeIdFor(depKind, rawId);
    if (nodeMap.has(nid)) return nid;

    if (depKind === "item") {
      const def = pack.items.get(rawId);
      addNode({
        id: nid,
        kind: "item",
        rawId,
        label: def?.name ?? rawId,
        subtitle: def ? `${def.category}` : "missing item",
        group,
        details: def ? [def.description] : [`Missing ItemDef "${rawId}"`],
      });
    } else if (depKind === "skill") {
      const def = pack.skills.get(rawId);
      addNode({
        id: nid,
        kind: "condition",
        rawId,
        label: def ? `Skill: ${def.name}` : `Skill: ${rawId}`,
        group,
        details: def ? [def.description] : [`Missing SkillDef "${rawId}"`],
      });
    } else if (depKind === "enemy") {
      const def = pack.enemies.get(rawId);
      addNode({
        id: nid,
        kind: "condition",
        rawId,
        label: def ? `Defeat ${def.name}` : `Enemy: ${rawId}`,
        group,
        details: def
          ? [`Rank ${def.rank} · Lv.${def.level}`, def.description]
          : [`Missing EnemyDef "${rawId}"`],
      });
    } else if (depKind === "currency") {
      addNode({
        id: nid,
        kind: "condition",
        rawId,
        label: rawId === "mortal" ? "Mortal Coins" : `Currency: ${rawId}`,
        group,
        details: [`Currency gate (${rawId})`],
      });
    } else if (depKind === "flag") {
      addNode({
        id: nid,
        kind: "condition",
        rawId,
        label: `Flag: ${rawId}`,
        group,
        details: [`Runtime flag "${rawId}"`],
      });
    } else if (depKind === "custom") {
      addNode({
        id: nid,
        kind: "condition",
        rawId,
        label: `Custom: ${rawId}`,
        group,
        details: [`Custom predicate dependency "${rawId}"`],
      });
    }
    return nid;
  };

  // 1. Register scenes and infer group ownership ("main" vs "sandbox") for dialogues, quests, areas.
  const sceneGroupMap = new Map<string, string>();
  const dialogueGroups = new Map<string, string>();
  const dialogueOriginScene = new Map<string, string>();
  const questGroups = new Map<string, string>();
  const areaGroups = new Map<string, string>();

  const propagateDialogueOwnership = (dialogueId: string, group: string, sceneId?: string): void => {
    if (dialogueGroups.has(dialogueId)) return;
    dialogueGroups.set(dialogueId, group);
    if (sceneId) dialogueOriginScene.set(dialogueId, sceneId);
    const d = pack.dialogues.get(dialogueId);
    if (!d) return;
    for (const opt of d.options ?? []) {
      const sq = getStartQuestId(opt.effects);
      if (sq) questGroups.set(sq, group);
      if (opt.effects?.enterArea) areaGroups.set(opt.effects.enterArea, group);
      if (opt.effects?.openDialogue) {
        propagateDialogueOwnership(opt.effects.openDialogue, group, sceneId);
      }
    }
  };

  for (const scene of pack.scenes.all()) {
    const group = scene.group ?? "main";
    sceneGroupMap.set(scene.id, group);
    addNode({
      id: nodeIdFor("scene", scene.id),
      kind: "scene",
      rawId: scene.id,
      label: staticSceneLabel(scene),
      subtitle: staticAreaLabel(scene),
      group,
      sceneId: scene.id,
      areaName: staticAreaLabel(scene),
      details: [
        `Scene ID: ${scene.id}`,
        `Area: ${staticAreaLabel(scene)}`,
        `Choices: ${scene.choices.length}`,
        ...(scene.shop ? [`Shop: ${scene.shop.id} (${scene.shop.items.length} wares)`] : []),
        ...(scene.isIndoors ? ["Indoors"] : ["Outdoors"]),
      ],
    });

    for (const c of scene.choices) {
      const sq = getStartQuestId(c.effects);
      if (sq) questGroups.set(sq, group);
      if (c.effects?.enterArea) areaGroups.set(c.effects.enterArea, group);
      if (c.effects?.openDialogue) {
        propagateDialogueOwnership(c.effects.openDialogue, group, scene.id);
      }
    }
  }

  for (const d of pack.dialogues.all()) {
    const group = dialogueGroups.get(d.id) ?? "main";
    const sceneId = dialogueOriginScene.get(d.id);
    const cosmetic = Boolean(d.cosmetic);
    const speakerLabel = d.graphSpeaker ?? (typeof d.speaker === "string" ? d.speaker : d.id);
    const details: string[] = [
      `Dialogue ID: ${d.id}`,
      `Speaker: ${speakerLabel}`,
      cosmetic ? "Type: Cosmetic / Optional" : "Type: Story / Consequential",
    ];
    if (d.variants && d.variants.length > 0) {
      details.push(`Greeting variants: ${d.variants.length}`);
    }
    for (const opt of d.options ?? []) {
      const gate = opt.showWhen ? ` [if ${describeRequirement(opt.showWhen, names)}]` : "";
      details.push(`Option: > ${opt.label}${gate}`);
    }
    addNode({
      id: nodeIdFor("dialogue", d.id),
      kind: "dialogue",
      rawId: d.id,
      label: `${speakerLabel}: ${d.id}`,
      subtitle: cosmetic ? "Cosmetic Dialogue" : "Story Dialogue",
      group,
      ...(sceneId ? { sceneId } : {}),
      cosmetic,
      details,
    });
  }

  for (const quest of pack.quests.all()) {
    const group = questGroups.get(quest.id) ?? "main";
    addNode({
      id: nodeIdFor("quest", quest.id),
      kind: "quest",
      rawId: quest.id,
      label: quest.name,
      subtitle: quest.giver ? `Quest · ${quest.giver}` : "Quest",
      group,
      details: [
        `Quest ID: ${quest.id}`,
        typeof quest.description === "string" ? quest.description : "(dynamic description)",
        ...quest.objectives.map((o) => `Objective: ${o.description} (0/${o.target})`),
        `Reward: ${quest.rewardSummary}`,
        ...(quest.manualTurnIn ? ["Turn-in: manual (report back to NPC)"] : []),
      ],
    });
  }

  for (const area of pack.areas.all()) {
    const group = areaGroups.get(area.id) ?? sceneGroupMap.get(area.returnSceneId) ?? "main";
    addNode({
      id: nodeIdFor("area", area.id),
      kind: "area",
      rawId: area.id,
      label: area.name,
      subtitle: area.size < 0 ? "Combat · Endless" : `Combat · ${area.size} encounters`,
      group,
      details: [
        `Area ID: ${area.id}`,
        area.description,
        `Enemies: ${
          area.enemies.map((e) => pack.enemies.get(e.enemyId)?.name ?? e.enemyId).join(", ")
        }`,
        `Returns to: ${area.returnSceneId}`,
      ],
    });
  }

  for (const trial of pack.trials.all()) {
    const factorLines = trial.factors.map(
      (f) =>
        `+${f.weightPct}% [${f.display}] ${f.label ?? describeRequirement(f.req, names)}${
          f.consume === "onComplete" ? " (consumed)" : ""
        }`,
    );
    const tierLines = [...trial.tiers]
      .sort((a, b) => a.minPct - b.minPct)
      .map((t) => `${t.minPct}% ${t.name}: ${t.description}`);
    addNode({
      id: nodeIdFor("trial", trial.id),
      kind: "trial",
      rawId: trial.id,
      label: trial.name,
      subtitle: `Trial (${trial.tierMode}) · min ${trial.minPassPct}%`,
      group: "main",
      areaName: trial.areaName,
      details: [
        `Trial ID: ${trial.id}`,
        trial.description,
        `Base: ${trial.basePct ?? 0}% · Pass >= ${trial.minPassPct}% · Mode: ${trial.tierMode}`,
        ...factorLines,
        ...tierLines,
      ],
    });
  }

  // 2. Register all scene choices (tasks).
  for (const scene of pack.scenes.all()) {
    const group = scene.group ?? "main";
    for (const choice of scene.choices) {
      const isFinite = Boolean(choice.finite);
      const kind: GraphNodeKind = isFinite ? "task_finite" : "task_loop";
      const durText = choice.continuous
        ? "continuous"
        : choice.durationSec
        ? `${choice.durationSec}s${choice.repeatable ? " ∞" : ""}`
        : "instant";

      const details: string[] = [
        `Task ID: ${choice.id}`,
        `Scene: ${staticSceneLabel(scene)} (${scene.id})`,
        `Timing: ${durText}${
          isFinite
            ? " · finite (one-shot)"
            : choice.continuous
            ? " · continuous"
            : choice.repeatable
            ? " · repeatable"
            : ""
        }`,
      ];
      if (choice.showWhen) details.push(`showWhen: ${describeRequirement(choice.showWhen, names)}`);
      if (choice.hideWhen) details.push(`hideWhen: ${describeRequirement(choice.hideWhen, names)}`);
      for (const spec of choice.require ?? []) {
        details.push(`require [${spec.display}]: ${spec.label ?? describeRequirement(spec.req, names)}`);
      }
      if (choice.effects?.difficultyNote) {
        details.push(`Difficulty: ${choice.effects.difficultyNote}`);
      }

      addNode({
        id: nodeIdFor("task", choice.id),
        kind,
        rawId: choice.id,
        label: staticChoiceLabel(choice),
        subtitle: `${staticSceneLabel(scene)} · ${durText}`,
        group,
        sceneId: scene.id,
        areaName: staticAreaLabel(scene),
        details,
      });
    }
  }

  // 3. Compute scene reachability BFS from startSceneId (following choices, dialogues, areas, hooks).
  const sceneDepth = new Map<string, number>();
  const sceneAdj = new Map<string, Set<string>>();
  const addSceneLink = (fromSceneId: string, toSceneId: string) => {
    if (!sceneAdj.has(fromSceneId)) sceneAdj.set(fromSceneId, new Set());
    sceneAdj.get(fromSceneId)!.add(toSceneId);
  };

  const collectDialogueMoveTargets = (dialogueId: string, seen = new Set<string>()): string[] => {
    if (seen.has(dialogueId)) return [];
    seen.add(dialogueId);
    const d = pack.dialogues.get(dialogueId);
    if (!d) return [];
    const targets: string[] = [];
    for (const opt of d.options ?? []) {
      const m = getMoveTargetId(opt.effects);
      if (m) targets.push(m);
      if (opt.effects?.openDialogue) {
        targets.push(...collectDialogueMoveTargets(opt.effects.openDialogue, seen));
      }
    }
    return targets;
  };

  const itemGrantScenes = new Map<string, Set<string>>();
  for (const scene of pack.scenes.all()) {
    for (const c of scene.choices) {
      const moveTarget = getMoveTargetId(c.effects);
      if (moveTarget) addSceneLink(scene.id, moveTarget);
      if (c.effects?.enterArea) {
        const area = pack.areas.get(c.effects.enterArea);
        if (area) addSceneLink(scene.id, area.returnSceneId);
      }
      if (c.effects?.openDialogue) {
        for (const mt of collectDialogueMoveTargets(c.effects.openDialogue)) {
          addSceneLink(scene.id, mt);
        }
      }
      for (const spec of c.effects?.giveItems ?? []) {
        if (!itemGrantScenes.has(spec.itemId)) itemGrantScenes.set(spec.itemId, new Set());
        itemGrantScenes.get(spec.itemId)!.add(scene.id);
      }
    }
  }

  for (const hook of pack.graphHooks ?? []) {
    if (hook.toKind === "scene") {
      if (hook.fromKind === "scene") {
        addSceneLink(hook.fromId, hook.toId);
      } else if (hook.fromKind === "item") {
        for (const sId of itemGrantScenes.get(hook.fromId) ?? []) {
          addSceneLink(sId, hook.toId);
        }
      } else if (hook.fromKind === "task") {
        const taskNode = nodeMap.get(nodeIdFor("task", hook.fromId));
        if (taskNode?.sceneId) addSceneLink(taskNode.sceneId, hook.toId);
      }
    } else if (hook.toKind === "dialogue") {
      const targets = collectDialogueMoveTargets(hook.toId);
      if (hook.fromKind === "item") {
        for (const sId of itemGrantScenes.get(hook.fromId) ?? []) {
          for (const t of targets) addSceneLink(sId, t);
        }
      }
    }
  }

  if (pack.scenes.has(pack.rules.startSceneId)) {
    const queue: string[] = [pack.rules.startSceneId];
    sceneDepth.set(pack.rules.startSceneId, 0);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const d = sceneDepth.get(cur)!;
      for (const nxt of sceneAdj.get(cur) ?? []) {
        if (!sceneDepth.has(nxt) && pack.scenes.has(nxt)) {
          sceneDepth.set(nxt, d + 1);
          queue.push(nxt);
        }
      }
    }
  }

  const sandboxDepth = new Map<string, number>();
  if (pack.scenes.has(pack.rules.respawnSceneId) && !sceneDepth.has(pack.rules.respawnSceneId)) {
    const q: string[] = [pack.rules.respawnSceneId];
    sandboxDepth.set(pack.rules.respawnSceneId, 0);
    while (q.length > 0) {
      const cur = q.shift()!;
      const d = sandboxDepth.get(cur)!;
      for (const nxt of sceneAdj.get(cur) ?? []) {
        if (!sandboxDepth.has(nxt) && pack.scenes.has(nxt)) {
          sandboxDepth.set(nxt, d + 1);
          q.push(nxt);
        }
      }
    }
  }

  const unreachableSceneIds: string[] = [];
  for (const scene of pack.scenes.all()) {
    if (scene.group === "sandbox") continue;
    if (!sceneDepth.has(scene.id)) {
      unreachableSceneIds.push(scene.id);
      const sn = nodeMap.get(nodeIdFor("scene", scene.id));
      if (sn) sn.unreachable = true;
    }
  }

  const effectiveSceneDepth = (sceneId: string): number | undefined =>
    sceneDepth.get(sceneId) ?? sandboxDepth.get(sceneId);

  const scenesWithFiniteUnlocker = new Set<string>();
  for (const scene of pack.scenes.all()) {
    for (const c of scene.choices) {
      const mt = getMoveTargetId(c.effects);
      if (c.finite && mt) scenesWithFiniteUnlocker.add(mt);
    }
  }

  // 4. Shared helpers for wiring Requirement edges & EffectBlock output edges.
  const addRequirementEdges = (
    targetNodeId: string,
    group: string,
    reqObj: Requirement | undefined,
    mode: "showWhen" | "require" | "trialFactor",
    spec?: RequirementSpec,
    weightLabel?: string,
  ): void => {
    if (!reqObj) return;
    const deps = extractRequirementDeps(reqObj);
    for (const dep of deps) {
      const fromId = ensureConditionOrItemNode(dep.kind, dep.id, group);
      const missing = !nodeMap.has(fromId);
      const isMonotonic = dep.monotonic && mode !== "trialFactor";
      const edgeKind: GraphEdgeKind =
        mode === "trialFactor"
          ? "trial_factor"
          : dep.monotonic
          ? "prereq"
          : "live_req";
      const labelParts: string[] = [];
      if (weightLabel) labelParts.push(weightLabel);
      if (dep.label) labelParts.push(dep.label);
      if (spec && spec.display !== "explicit") labelParts.push(`[${spec.display}]`);
      addEdge(fromId, targetNodeId, edgeKind, {
        label: labelParts.length > 0 ? labelParts.join(" ") : undefined,
        monotonic: isMonotonic,
        dashed: !isMonotonic,
        broken: missing,
      });
    }
  };

  const wireEffects = (
    sourceNid: string,
    effects: EffectBlock | undefined,
    ctx: { group: string; originSceneId?: string; isFinite?: boolean; edgePrefix?: string },
  ): void => {
    if (!effects) return;
    const prefix = ctx.edgePrefix ? `${ctx.edgePrefix}: ` : "";

    if (effects.openDialogue) {
      const dDef = pack.dialogues.get(effects.openDialogue);
      const dNid = nodeIdFor("dialogue", effects.openDialogue);
      addEdge(sourceNid, dNid, "produces", {
        label: ctx.edgePrefix,
        monotonic: true,
        dashed: Boolean(dDef?.cosmetic),
        broken: !nodeMap.has(dNid),
      });
    }
    for (const spec of effects.giveItems ?? []) {
      const itemNid = ensureConditionOrItemNode("item", spec.itemId, ctx.group);
      addEdge(sourceNid, itemNid, "produces", {
        label: `${prefix}grants`,
        monotonic: false,
        dashed: false,
      });
    }
    for (const sk of effects.unlockSkills ?? []) {
      const skNid = ensureConditionOrItemNode("skill", sk.skillId, ctx.group);
      addEdge(sourceNid, skNid, "produces", {
        label: `${prefix}unlocks Lv.${sk.level ?? 1}`,
        monotonic: true,
        dashed: false,
      });
    }
    for (const spec of effects.removeItems ?? []) {
      const itemNid = ensureConditionOrItemNode("item", spec.itemId, ctx.group);
      const amt = spec.amount ?? 1;
      const consumeLabel = `${prefix}consumes${amt > 1 ? ` x${amt}` : ""}`;
      // If `showWhen`/`require` already drew a `hasItem` live_req edge for the same pair,
      // upgrade it to `consumes` instead of stacking two overlapping arrows.
      const existing = edges.find(
        (e) => e.from === itemNid && e.to === sourceNid && e.kind === "live_req",
      );
      if (existing) {
        existing.label = consumeLabel;
      } else {
        addEdge(itemNid, sourceNid, "live_req", {
          label: consumeLabel,
          monotonic: false,
          dashed: true,
        });
      }
    }
    const startQ = getStartQuestId(effects);
    if (startQ) {
      const qNid = nodeIdFor("quest", startQ);
      addEdge(sourceNid, qNid, "produces", {
        label: `${prefix}starts`,
        monotonic: true,
        dashed: false,
        broken: !nodeMap.has(qNid),
      });
    }
    if (effects.completeQuest) {
      const qNid = nodeIdFor("quest", effects.completeQuest);
      addEdge(sourceNid, qNid, "hook", {
        label: `${prefix}turns in`,
        monotonic: false,
        dashed: true,
        broken: !nodeMap.has(qNid),
      });
    }
    if (effects.enterArea) {
      const aNid = nodeIdFor("area", effects.enterArea);
      addEdge(sourceNid, aNid, "produces", {
        label: effects.difficultyNote ?? `${prefix}combat`,
        monotonic: true,
        dashed: false,
        broken: !nodeMap.has(aNid),
      });
    }
    if (effects.attemptTrial) {
      const tNid = nodeIdFor("trial", effects.attemptTrial);
      addEdge(sourceNid, tNid, "produces", {
        label: `${prefix}attempt`,
        monotonic: true,
        dashed: false,
        broken: !nodeMap.has(tNid),
      });
    }
    const moveTarget = getMoveTargetId(effects);
    if (moveTarget) {
      const targetSceneNid = nodeIdFor("scene", moveTarget);
      const fromD = ctx.originSceneId ? effectiveSceneDepth(ctx.originSceneId) : undefined;
      const toD = effectiveSceneDepth(moveTarget);
      const alreadyHasFinite = scenesWithFiniteUnlocker.has(moveTarget);
      const isForwardUnlock =
        toD !== undefined &&
        (fromD === undefined ? Boolean(ctx.isFinite) : toD > fromD) &&
        (!alreadyHasFinite || Boolean(ctx.isFinite));
      addEdge(sourceNid, targetSceneNid, isForwardUnlock ? "unlocks_scene" : "travel", {
        label: isForwardUnlock ? `${prefix}unlocks` : `${prefix}travel`,
        monotonic: isForwardUnlock,
        dashed: !isForwardUnlock,
        broken: !nodeMap.has(targetSceneNid),
      });
    }
  };

  // 5. Wire Scene choices & shop stock items.
  for (const scene of pack.scenes.all()) {
    const group = scene.group ?? "main";
    const sceneNid = nodeIdFor("scene", scene.id);

    for (const entry of scene.shop?.items ?? []) {
      const itemNid = ensureConditionOrItemNode("item", entry.itemId, group);
      const stockTxt = entry.stock !== undefined && entry.stock >= 0
        ? ` x${entry.stock}${entry.restock === "daily" ? "/day" : ""}`
        : "";
      addEdge(sceneNid, itemNid, "produces", {
        label: `sells ${entry.price}c${stockTxt}`,
        monotonic: false,
        dashed: true,
        broken: !pack.items.has(entry.itemId),
      });
    }

    for (const choice of scene.choices) {
      const taskNid = nodeIdFor("task", choice.id);
      const showDeps = extractRequirementDeps(choice.showWhen);
      const hasMonotonicPrereq = showDeps.some((d) => d.monotonic);
      if (!hasMonotonicPrereq) {
        addEdge(sceneNid, taskNid, "contains", { monotonic: true, dashed: false });
      }

      addRequirementEdges(taskNid, group, choice.showWhen, "showWhen");
      for (const spec of choice.require ?? []) {
        addRequirementEdges(taskNid, group, spec.req, "require", spec);
      }

      wireEffects(taskNid, choice.effects, {
        group,
        originSceneId: scene.id,
        isFinite: Boolean(choice.finite),
      });
    }
  }

  // 6. Wire DialogueDef branching options directly from executable DialogueChoiceDef.
  for (const d of pack.dialogues.all()) {
    const group = dialogueGroups.get(d.id) ?? "main";
    const originSceneId = dialogueOriginScene.get(d.id);
    const parentNid = nodeIdFor("dialogue", d.id);

    for (const opt of d.options ?? []) {
      const childDlgId = opt.effects?.openDialogue;
      if (childDlgId) {
        const childNid = nodeIdFor("dialogue", childDlgId);
        const childDef: DialogueDef | undefined = pack.dialogues.get(childDlgId);
        addEdge(parentNid, childNid, "produces", {
          label: opt.label,
          monotonic: true,
          dashed: Boolean(childDef?.cosmetic),
          broken: !nodeMap.has(childNid),
        });
        addRequirementEdges(childNid, group, opt.showWhen, "showWhen");
        for (const spec of opt.require ?? []) {
          addRequirementEdges(childNid, group, spec.req, "require", spec);
        }
        // Wire the remaining effects (excluding openDialogue itself) from the child dialogue beat.
        const rest: EffectBlock = { ...opt.effects, openDialogue: undefined };
        wireEffects(childNid, rest, { group, originSceneId, isFinite: true });
      } else {
        wireEffects(parentNid, opt.effects, {
          group,
          originSceneId,
          isFinite: true,
          edgePrefix: opt.label,
        });
      }
    }
  }

  // 7. Wire Trial prerequisites & optional percentage checklist factors.
  for (const trial of pack.trials.all()) {
    const trialNid = nodeIdFor("trial", trial.id);
    addRequirementEdges(trialNid, "main", trial.showWhen, "showWhen");
    for (const spec of trial.require ?? []) {
      addRequirementEdges(trialNid, "main", spec.req, "require", spec);
    }
    for (const factor of trial.factors) {
      addRequirementEdges(
        trialNid,
        "main",
        factor.req,
        "trialFactor",
        { req: factor.req, display: factor.display, label: factor.label },
        `+${factor.weightPct}%`,
      );
    }
  }

  // 8. Wire declared reactive hooks (`pack.graphHooks`).
  for (const hook of pack.graphHooks ?? []) {
    const fromNid =
      hook.fromKind === "item"
        ? ensureConditionOrItemNode("item", hook.fromId, "main")
        : nodeIdFor(hook.fromKind, hook.fromId);
    const toNid = nodeIdFor(hook.toKind, hook.toId);
    addEdge(fromNid, toNid, "hook", {
      label: hook.label,
      monotonic: false,
      dashed: hook.dashed ?? true,
      broken: !nodeMap.has(fromNid) || !nodeMap.has(toNid),
    });
  }

  // 9. Run 3-color DFS cycle detection over the monotonic progression subgraph.
  const monoAdj = new Map<string, string[]>();
  for (const e of edges) {
    if (!e.monotonic) continue;
    if (!monoAdj.has(e.from)) monoAdj.set(e.from, []);
    monoAdj.get(e.from)!.push(e.to);
  }

  const state = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const cycles: string[][] = [];

  const dfs = (u: string): void => {
    state.set(u, 1);
    stack.push(u);
    for (const v of monoAdj.get(u) ?? []) {
      const st = state.get(v) ?? 0;
      if (st === 1) {
        const idx = stack.indexOf(v);
        if (idx !== -1) {
          const cyc = [...stack.slice(idx), v];
          cycles.push(cyc);
          for (const nid of cyc) {
            const node = nodeMap.get(nid);
            if (node) node.inCycle = true;
          }
        }
      } else if (st === 0) {
        dfs(v);
      }
    }
    stack.pop();
    state.set(u, 2);
  };

  for (const nid of nodeMap.keys()) {
    if ((state.get(nid) ?? 0) === 0) {
      dfs(nid);
    }
  }

  return {
    nodes: [...nodeMap.values()],
    edges,
    cycles,
    unreachableSceneIds,
  };
}
