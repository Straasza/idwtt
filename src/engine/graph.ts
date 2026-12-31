import type { ContentPack } from "./registry.ts";
import {
  describeRequirement,
  extractRequirementDeps,
  type RequirementNameResolver,
} from "./requirements.ts";
import type { Requirement, RequirementSpec, SceneChoice, SceneDef } from "./types.ts";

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
  return typeof choice.label === "string" ? choice.label : choice.id;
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
 * Extracts the unified static State Graph directly from a ContentPack.
 * Shared by `verifier.ts` (cycle & reachability verification) and
 * `scripts/build_graph.ts` (dev-only interactive HTML visualizer).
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
        details: def ? [`Rank ${def.rank} · Lv.${def.level}`, def.description] : [`Missing EnemyDef "${rawId}"`],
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

  // 1. Register scenes, quests, areas, and trials first so target nodes exist.
  const sceneGroupMap = new Map<string, string>();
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
        ...(scene.isIndoors ? ["Indoors"] : ["Outdoors"]),
      ],
    });
  }

  // Determine quest & area groups by which scenes reference them (default "main").
  const questGroups = new Map<string, string>();
  const areaGroups = new Map<string, string>();
  for (const scene of pack.scenes.all()) {
    const g = scene.group ?? "main";
    for (const c of scene.choices) {
      if (c.produces?.startsQuestId) questGroups.set(c.produces.startsQuestId, g);
      if (c.produces?.entersAreaId) areaGroups.set(c.produces.entersAreaId, g);
    }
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
        quest.description,
        ...quest.objectives.map((o) => `Objective: ${o.description} (0/${o.target})`),
        `Reward: ${quest.rewardSummary}`,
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
        `Enemies: ${area.enemies.map((e) => pack.enemies.get(e.enemyId)?.name ?? e.enemyId).join(", ")}`,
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

  // 2. Register all scene choices (tasks) and any dialogues they produce.
  for (const scene of pack.scenes.all()) {
    const group = scene.group ?? "main";
    for (const choice of scene.choices) {
      const isFinite = Boolean(choice.finite);
      const kind: GraphNodeKind = isFinite ? "task_finite" : "task_loop";
      const durText = choice.durationSec
        ? `${choice.durationSec}s${choice.repeatable ? " ∞" : ""}`
        : "instant";

      const details: string[] = [
        `Task ID: ${choice.id}`,
        `Scene: ${staticSceneLabel(scene)} (${scene.id})`,
        `Timing: ${durText}${isFinite ? " · finite (one-shot)" : choice.repeatable ? " · repeatable" : ""}`,
      ];
      if (choice.showWhen) details.push(`showWhen: ${describeRequirement(choice.showWhen, names)}`);
      if (choice.hideWhen) details.push(`hideWhen: ${describeRequirement(choice.hideWhen, names)}`);
      for (const spec of choice.require ?? []) {
        details.push(`require [${spec.display}]: ${spec.label ?? describeRequirement(spec.req, names)}`);
      }
      if (choice.produces?.difficultyNote) {
        details.push(`Difficulty: ${choice.produces.difficultyNote}`);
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

      if (choice.produces?.dialogueId) {
        const dId = choice.produces.dialogueId;
        const cosmetic = Boolean(choice.produces.dialogueCosmetic);
        addNode({
          id: nodeIdFor("dialogue", dId),
          kind: "dialogue",
          rawId: dId,
          label: choice.produces.dialogueSpeaker
            ? `${choice.produces.dialogueSpeaker}: ${dId}`
            : dId,
          subtitle: cosmetic ? "Cosmetic Dialogue" : "Story Dialogue",
          group,
          sceneId: scene.id,
          areaName: staticAreaLabel(scene),
          cosmetic,
          details: [
            `Dialogue ID: ${dId}`,
            ...(choice.produces.dialogueSpeaker
              ? [`Speaker: ${choice.produces.dialogueSpeaker}`]
              : []),
            cosmetic ? "Type: Cosmetic (optional/flavor)" : "Type: Story / Consequential",
            `Triggered by: ${choice.id}`,
          ],
        });
      }
    }
  }

  // 3. Compute scene reachability BFS from startSceneId so we can classify forward scene unlocks
  //    vs. bidirectional travel return links, AND detect unreachable scenes.
  const sceneDepth = new Map<string, number>();
  const sceneAdj = new Map<string, Set<string>>();
  const addSceneLink = (fromSceneId: string, toSceneId: string) => {
    if (!sceneAdj.has(fromSceneId)) sceneAdj.set(fromSceneId, new Set());
    sceneAdj.get(fromSceneId)!.add(toSceneId);
  };

  for (const scene of pack.scenes.all()) {
    for (const c of scene.choices) {
      if (c.produces?.movesToSceneId) addSceneLink(scene.id, c.produces.movesToSceneId);
      if (c.produces?.entersAreaId) {
        const area = pack.areas.get(c.produces.entersAreaId);
        if (area) addSceneLink(scene.id, area.returnSceneId);
      }
    }
  }
  // Include reactive graphHooks that lead to a scene (e.g., discarding broomstick -> ch0_thwack).
  // Locate which scene(s) grant/host the hook's source node.
  const itemGrantScenes = new Map<string, Set<string>>();
  for (const scene of pack.scenes.all()) {
    for (const c of scene.choices) {
      for (const itemId of c.produces?.grantsItems ?? []) {
        if (!itemGrantScenes.has(itemId)) itemGrantScenes.set(itemId, new Set());
        itemGrantScenes.get(itemId)!.add(scene.id);
      }
    }
  }
  for (const hook of pack.graphHooks ?? []) {
    if (hook.toKind !== "scene") continue;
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

  // Also run a secondary depth BFS from respawnSceneId for sandbox scenes so sandbox layouts flow cleanly.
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

  // 4. Wire requirement & outcome edges for every scene choice.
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

  // Track scenes that already have a dedicated finite story choice unlocking them,
  // so repeatable travel shortcuts to those same scenes are drawn as dashed travel links.
  const scenesWithFiniteUnlocker = new Set<string>();
  for (const scene of pack.scenes.all()) {
    for (const c of scene.choices) {
      if (c.finite && c.produces?.movesToSceneId) {
        scenesWithFiniteUnlocker.add(c.produces.movesToSceneId);
      }
    }
  }

  for (const scene of pack.scenes.all()) {
    const group = scene.group ?? "main";
    const sceneNid = nodeIdFor("scene", scene.id);

    for (const choice of scene.choices) {
      const taskNid = nodeIdFor("task", choice.id);

      // Connect scene -> task if this task has NO monotonic in-scene prerequisite
      // (so the graph stays clean instead of drawing a fan from the scene to every sequential beat).
      const showDeps = extractRequirementDeps(choice.showWhen);
      const hasMonotonicPrereq = showDeps.some((d) => d.monotonic);
      if (!hasMonotonicPrereq) {
        addEdge(sceneNid, taskNid, "contains", { monotonic: true, dashed: false });
      }

      addRequirementEdges(taskNid, group, choice.showWhen, "showWhen");
      for (const spec of choice.require ?? []) {
        addRequirementEdges(taskNid, group, spec.req, "require", spec);
      }

      // Outcomes (produces)
      const p = choice.produces;
      if (p) {
        if (p.dialogueId) {
          addEdge(taskNid, nodeIdFor("dialogue", p.dialogueId), "produces", {
            monotonic: true,
            dashed: Boolean(p.dialogueCosmetic),
          });
        }
        for (const itemId of p.grantsItems ?? []) {
          const itemNid = ensureConditionOrItemNode("item", itemId, group);
          addEdge(taskNid, itemNid, "produces", {
            label: "grants",
            monotonic: false,
            dashed: false,
          });
        }
        if (p.startsQuestId) {
          const qNid = nodeIdFor("quest", p.startsQuestId);
          addEdge(taskNid, qNid, "produces", {
            label: "starts",
            monotonic: true,
            dashed: false,
            broken: !nodeMap.has(qNid),
          });
        }
        if (p.entersAreaId) {
          const aNid = nodeIdFor("area", p.entersAreaId);
          addEdge(taskNid, aNid, "produces", {
            label: p.difficultyNote ?? "combat",
            monotonic: true,
            dashed: false,
            broken: !nodeMap.has(aNid),
          });
        }
        if (p.attemptsTrialId) {
          const tNid = nodeIdFor("trial", p.attemptsTrialId);
          addEdge(taskNid, tNid, "produces", {
            label: "attempt",
            monotonic: true,
            dashed: false,
            broken: !nodeMap.has(tNid),
          });
        }
        if (p.movesToSceneId) {
          const targetSceneNid = nodeIdFor("scene", p.movesToSceneId);
          const fromD = effectiveSceneDepth(scene.id);
          const toD = effectiveSceneDepth(p.movesToSceneId);
          const alreadyHasFinite = scenesWithFiniteUnlocker.has(p.movesToSceneId);
          const isForwardUnlock =
            fromD !== undefined &&
            toD !== undefined &&
            toD > fromD &&
            (!alreadyHasFinite || Boolean(choice.finite));
          addEdge(taskNid, targetSceneNid, isForwardUnlock ? "unlocks_scene" : "travel", {
            label: isForwardUnlock ? "unlocks" : "travel",
            monotonic: isForwardUnlock,
            dashed: !isForwardUnlock,
            broken: !nodeMap.has(targetSceneNid),
          });
        }
      }
    }
  }

  // 5. Wire Trial prerequisites & optional percentage checklist factors.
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

  // 6. Wire declared reactive hooks (`pack.graphHooks`).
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

  // 7. Run 3-color DFS cycle detection over the monotonic progression subgraph.
  const monoAdj = new Map<string, string[]>();
  for (const e of edges) {
    if (!e.monotonic) continue;
    if (!monoAdj.has(e.from)) monoAdj.set(e.from, []);
    monoAdj.get(e.from)!.push(e.to);
  }

  const state = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=visited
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
