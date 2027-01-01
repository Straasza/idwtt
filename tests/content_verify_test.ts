import { createGameContent } from "../src/content/index.ts";
import { buildStateGraph } from "../src/engine/graph.ts";
import { Registry } from "../src/engine/registry.ts";
import { req } from "../src/engine/requirements.ts";
import { verifyContentPack } from "../src/engine/verifier.ts";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

Deno.test("ContentPack passes static integrity verifier with zero errors and zero warnings", () => {
  const pack = createGameContent();
  const issues = verifyContentPack(pack);
  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");
  assert(
    errors.length === 0,
    `ContentPack has verification errors:\n${errors.map((e) => `${e.path}: ${e.message}`).join("\n")}`,
  );
  assert(
    warnings.length === 0,
    `ContentPack has verification warnings:\n${warnings.map((w) => `${w.path}: ${w.message}`).join("\n")}`,
  );

  const graph = buildStateGraph(pack);
  assert(graph.cycles.length === 0, "live ContentPack has zero progression cycles");
  assert(graph.unreachableSceneIds.length === 0, "all non-sandbox scenes are reachable from startSceneId");
  const guardDialogue = graph.nodes.find((n) => n.id === "dialogue:prison_guard_softlock");
  assert(guardDialogue && guardDialogue.cosmetic === true, "Prison Guard dialogue is tagged cosmetic");
});

Deno.test("Verifier detects cycles in the monotonic progression DAG", () => {
  const pack = createGameContent();
  const scenes = pack.scenes.all().map((s) => ({
    ...s,
    choices: s.choices.map((c) => ({ ...c })),
  }));
  const sc = scenes.find((s) => s.id === "stewards_courtyard");
  assert(sc, "found stewards_courtyard");
  // Inject a synthetic cycle: cycle_a requires cycle_b, cycle_b requires cycle_a
  sc.choices.push(
    {
      id: "cycle_a",
      label: "Cycle A",
      finite: true,
      showWhen: req.taskDone("cycle_b"),
      action: () => {},
    },
    {
      id: "cycle_b",
      label: "Cycle B",
      finite: true,
      showWhen: req.taskDone("cycle_a"),
      action: () => {},
    },
  );
  pack.scenes = new Registry(scenes);

  const issues = verifyContentPack(pack);
  const cycleErrors = issues.filter((i) => i.severity === "error" && i.path === "stateGraph.cycle");
  assert(cycleErrors.length >= 1, "verifier must report cycle error when monotonic tasks form a loop");
});

Deno.test("Verifier flags impossible-to-pass Trials and broken Requirement references", () => {
  const pack = createGameContent();
  pack.trials = new Registry([
    {
      id: "impossible_trial",
      name: "Impossible Trial",
      description: "Cannot reach minPassPct.",
      basePct: 10,
      minPassPct: 60,
      tierMode: "grade",
      factors: [
        {
          id: "bad_item_factor",
          req: req.hasItem("nonexistent_elixir", 1),
          weightPct: 20,
          display: "explicit",
        },
      ],
      tiers: [
        { id: "pass", name: "Pass", minPct: 60, description: "Pass." },
      ],
    },
  ]);

  const issues = verifyContentPack(pack);
  const errors = issues.filter((i) => i.severity === "error");
  assert(
    errors.some((e) => e.message.includes("nonexistent_elixir")),
    "verifier catches missing itemId inside TrialFactor requirement",
  );
  assert(
    errors.some((e) => e.message.includes("impossible to pass")),
    "verifier catches Trial whose max achievable score < minPassPct",
  );
});

Deno.test("Verifier catches broken DialogueDef option effects and unknown openDialogue targets", () => {
  const pack = createGameContent();
  pack.dialogues.register({
    id: "broken_npc_hub",
    speaker: "Broken NPC",
    lines: [{ kind: "speech", text: "Hi." }],
    options: [
      {
        id: "bad_branch",
        label: "Broken",
        effects: {
          openDialogue: "nonexistent_dialogue",
          startQuest: "nonexistent_quest",
        },
      },
    ],
  });

  const issues = verifyContentPack(pack);
  const errors = issues.filter((i) => i.severity === "error");
  assert(
    errors.some((e) => e.message.includes("nonexistent_dialogue")),
    "verifier catches missing DialogueDef ID in option effects",
  );
  assert(
    errors.some((e) => e.message.includes("nonexistent_quest")),
    "verifier catches missing QuestDef ID in option effects",
  );
});
