# State Graph, Requirements & Trials — Design Draft

Working architectural spec for making game progression **declarative, statically verifiable, and auto-visualizable** without over-engineering bespoke story moments.

Status: **Implemented** (pre-migration prototype preserved in git history).

---

## 1. Core Architectural Principle: "80% Declarative Data, 20% Escape Hatch"

Right now, Chapter 0 relies on opaque closures and a manually incremented `ch0_stage` integer (`0 → 1 → 2 → ... → 7`):
- A visualizer cannot read `(ctx) => ctx.getFlag("ch0_stage", 0) === 3`.
- Reordering or branching beats requires renumbering integers by hand.

Replacing stage integers with **declarative `Requirement` predicates** and **declared outcomes** solves both readability and visualization—**provided we avoid two classic traps:**

1. **Don't force transient state into a DAG.**
   - *Monotonic progression facts* (`taskDone`, `questDone`, `dialogueSeen`, `trialPassed`, `skillLevel`, `enemyDefeated`, `areaCleared`, `flag`) form a true **DAG** that `verifier.ts` can check for cycles and unreachable content.
   - *Reversible / live state* (`hasItem`, `itemEquipped`, `currency`, `inScene`, `notFlag`) is cyclic by nature (you can equip/unequip a broomstick or spend/buy Plum Wine). These are still declarative `Requirement`s, rendered in the visualizer as **condition badges / dashed edges** rather than topological DAG arrows.
2. **Keep an explicit `custom` escape hatch.**
   - Quirky reactive Easter eggs (like tossing the `Borrowed Broomstick` → Mu's `YES/NO` → `*THWACK*` → Sect Prison) should stay concise TypeScript hooks via `ContentPack.setup` rather than forcing a rigid JSON DSL to express every gag.
   - A `custom` requirement simply requires a human-readable `label` (and optional `graphDeps` IDs) so the visualizer still draws it truthfully.

---

## 2. Declarative Requirement Schema (Draft)

Separating **evaluation role** from **player disclosure** avoids combinatorial enum explosion:

### A. Predicate Types (`Requirement`)
```ts
export type Requirement =
  // Monotonic progression edges (DAG backbone)
  | { kind: "taskDone"; taskId: string; count?: number }
  | { kind: "questStatus"; questId: string; status: "active" | "completed" }
  | { kind: "dialogueSeen"; dialogueId: string }
  | { kind: "trialPassed"; trialId: string }
  | { kind: "skillLevel"; skillId: string; level: number }
  | { kind: "enemyDefeated"; enemyId: string; count?: number }
  | { kind: "areaCleared"; areaId: string }
  | { kind: "flag"; key: string; value?: boolean | number | string }
  // Reversible / live conditions (badges / dashed edges in visualizer)
  | { kind: "hasItem"; itemId: string; amount?: number }
  | { kind: "itemEquipped"; itemId: string }
  | { kind: "currency"; currencyId: string; amount: number }
  // Combinators & escape hatch
  | { kind: "all"; reqs: Requirement[] }
  | { kind: "any"; reqs: Requirement[] }
  | { kind: "not"; req: Requirement }
  | {
      kind: "custom";
      label: string;
      graphDeps?: string[]; // Optional node IDs for the visualizer
      test: (ctx: EngineContext) => boolean;
    };
```

### B. Three Independent Roles on Any Task / Dialogue / Unlock
- **`showWhen?: Requirement`** — Visibility gate. Until satisfied, the task/dialogue/location does not appear to the player.
- **`hideWhen?: Requirement`** — Auto-cleanup gate (like *Ink Remnant*'s `upper_mask` / `repeats: false` vanish). E.g., finite tasks automatically imply `hideWhen: { kind: "taskDone", taskId: self }`.
- **`require?: RequirementSpec[]`** — Hard usability gates when the item *is* visible (if unmet, greyed out / disabled, and auto-pauses active tasks if invalidated mid-run).

### C. Player Disclosure (`display` on `RequirementSpec`)
```ts
export interface RequirementSpec {
  req: Requirement;
  /** How this requirement is shown to the player UI. */
  display: "explicit" | "masked" | "hidden";
  /** Optional custom player-facing text (auto-generated from `req` if omitted). */
  label?: string;
}
```
- **`explicit`:** Shown clearly with live status (`[x] Borrowed Broomstick equipped`, `[ ] Foundation Pill`).
- **`masked`:** Shown as `Locked` / `???` (signals something exists without spoiling what).
- **`hidden`:** Evaluated silently; never shown in UI (useful for surprise bonuses or internal gates).

### D. Implicit Requirements (Combat / Power)
- Do **not** fake combat ability as an artificial `stat >= X` gate when real combat exists.
- Model combat gates honestly as **outcome nodes** (`enemyDefeated`, `areaCleared`) with optional designer metadata (`difficultyNote?: string`) for the visualizer.

---

## 3. Core Mechanic: "Trials" (Deterministic Tiered Thresholds — No RNG)

Major milestones (e.g., *Outer Disciple Application*, *Qi Sensing Assessment*, *Foundation Establishment Breakthrough*) are modeled as **`TrialDef`** with **deterministic completion thresholds** (zero RNG, zero save-scumming!):

```ts
export interface TrialFactor {
  id: string;
  req: Requirement;
  /** Completion percentage points contributed when satisfied (e.g., +20 = +20%). */
  weightPct: number;
  /** Shown in the Trial checklist as explicit, masked ("???"), or hidden (surprise). */
  display: "explicit" | "masked" | "hidden";
  label?: string;
  /** Optional consumption when completing the trial. */
  consume?: "never" | "onComplete";
}

export interface TrialTier {
  id: string;
  name: string;
  /** Minimum completion % required to earn this tier (e.g., 50, 70, 90, 100). */
  minPct: number;
  description: string;
  /** Permanent modifiers (e.g., Flawed / Mortal / Earth / Heaven Foundation buffs/debuffs). */
  modifiers?: Modifier[];
  onGrant?: (ctx: EngineContext) => void;
}

export interface TrialDef {
  id: string;
  name: string;
  description: string;
  showWhen?: Requirement;
  /** Hard minimums required just to enter/attempt (optional). */
  require?: RequirementSpec[];
  /** Base completion % before optional factors (default 0). */
  basePct?: number;
  /** Absolute minimum completion % required to attempt and pass (e.g., 50). */
  minPassPct: number;
  /** Cap on computed completion % (default 100). */
  maxPct?: number;
  /**
   * - "cumulative": every tier with minPct <= scorePct triggers (e.g., Outer Disciple:
   *   50% pass, 70% starter bundle, 90% extra NPC dialogue + early skill, 100% bonus).
   * - "grade": awards the single highest matching tier (e.g., Breakthrough:
   *   Flawed / Mortal / Earth / Heaven grade foundation with permanent buff/debuff).
   */
  tierMode: "cumulative" | "grade";
  factors: TrialFactor[];
  tiers: TrialTier[];
  repeatable?: boolean;
}
```

### Why Deterministic Tiered Trials Fit *I Don't Want to Train!*
- **Zero save-scumming, zero lost-pill frustration:** Preparation deterministically unlocks better grades and rewards.
- **Pure strategic agency:** A lazy protagonist can rush the Outer Disciple exam right at `50%` (minimum pass) OR over-prepare with side quests, favors, pills, and hidden clues to reach `90%–100%` or a **Heaven-grade Foundation**.
- **Consequential trade-offs:** Breakthrough trials (`tierMode: "grade"`) permanently stamp your foundation grade (`Flawed`, `Mortal`, `Earth`, `Heaven`), creating memorable build identity.

---

## 4. Concrete Example: Chapter 0 Without `ch0_stage`

Instead of opaque `ch0_stage === 0..7` integers, Chapter 0 becomes self-describing data:

- `ch0_wake_up` (finite, 3s) → produces dialogue `hu_orders`
- `ch0_talk_mu` (finite, 2s, `showWhen: taskDone("ch0_wake_up")`) → produces dialogue `mu_intro`
- `ch0_follow_mu` (finite, 2s, `showWhen: taskDone("ch0_talk_mu")`) → grants `broomstick`, unlocks panels
- `ch0_sweep_1` (finite, 5s, `showWhen: taskDone("ch0_follow_mu")`, `require: [itemEquipped("broomstick")]`)
- `ch0_sweep_2` (finite, 7s, `showWhen: taskDone("ch0_sweep_1")`, `require: [itemEquipped("broomstick")]`)
- `ch0_sweep_3` (finite, 10s, `showWhen: taskDone("ch0_sweep_2")`, `require: [itemEquipped("broomstick")]`)
- `ch0_follow_mu_room` (finite, 2s, `showWhen: taskDone("ch0_sweep_3")`) → unlocks `servant_quarters`, starts `tidy_courtyard` (3/10)
- `ch0_sweep_infinite` (repeatable, 5s, `showWhen: taskDone("ch0_follow_mu_room")`, `require: [itemEquipped("broomstick")]`)

Notice:
- **Zero magic numbers.**
- Every task completion is already tracked in `player.completedTasks: Record<string, number>` (which ALSO gives you lifetime completion counts for future mechanics/stats for free!).
- Any static script can inspect `createGameContent()` and immediately draw the exact graph above!

---

## 5. Dev-Only State Graph Visualizer (Zero Drift)

To prevent the visualizer from ever drifting out of sync with the game:
- **Single source of truth:** A Deno script (`deno task graph`) imports `createGameContent()` directly—never a separate manually-maintained graph file.
- **Automated validation in `verifier.ts` (`deno task test`):**
  1. Checks every `Requirement` target ID exists (`taskId`, `questId`, `itemId`, `skillId`, `enemyId`, `areaId`, `trialId`).
  2. Checks the monotonic `showWhen` / `produces` subgraph for **cycles** (hard error) and **unreachable nodes** (warning).
- **Interactive dev viewer (`dist/graph.html`, served locally via `deno task serve`, excluded from public GitHub Pages):**
  - Renders a clean interactive DAG (top-to-bottom or left-to-right by Chapter/Area), color-coded by node type:
    - **Scene / Location**
    - **Finite Story Task** vs. **Loopable Task**
    - **Dialogue** (consequential vs. cosmetic tag)
    - **Quest**
    - **Trial** (showing base % + optional checklist factors)
    - **Combat Area / Enemy**
  - Solid arrows = monotonic DAG dependencies (`showWhen` / `taskDone` / `questDone` / `trialPassed`).
  - Dashed edges / pills = live requirements (`hasItem`, `itemEquipped`, `currency`) & cosmetic/optional branches.
  - Highlights orphan/unreachable nodes and broken edges in bright vermilion.

---

## 6. Locked Decisions

1. **Trials are deterministic (no RNG):** Absolute minimum completion `%` to pass (e.g., `50%`), with higher `%` tiers unlocking better outcomes (`cumulative` reward tiers like `50% / 70% / 90% / 100%`, or `grade` tiers like `Flawed / Mortal / Earth / Heaven` foundation buffs/debuffs).
2. **Cosmetic dialogue in visualizer:** Included as distinct leaf nodes with a UI toggle (`Show cosmetic dialogue`) so the main progression spine stays clean.
3. **Migration timing:** Migrating engine + Chapter 0 now on top of the clean Chapter 0 prototype baseline.
