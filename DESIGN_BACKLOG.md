# Design Backlog — I Don't Want to Train!

Working design scratchpad for mechanics, world structure, economy, and progression.
Nothing here is locked in code yet—items move into `src/engine/` and `src/content/` once refined.

---

## 1. Core Architecture & Pacing Decisions

### Clock & Simulation Loop
- **Clock disabled for now (`rules.enableClock = false`):** Hide calendar/season/weather/moon UI and pause calendar advancement. Silent 1-tick simulation loop remains active for combat rounds, energy decay, status effects, timed tasks, and skill progression.
- *(Revisit later for Tournament Hall scheduling: either re-enable a lightweight day counter or trigger tournaments via progression milestones/cooldowns.)*

### Top-Center "Active Encounter" Panel (Combat OR Dialogue)
- Top-Center serves as the **Active Encounter** panel—blank when idle, displaying **Combat** (Cinnabar `#8c2a37` plaque) *or* **NPC Dialogue** (Deep Jade `#3d757a` plaque), never both simultaneously.
- Bottom-Center stays unobstructed for current **Location**, activity choices (`Talk to <NPC>`, tasks, rest, shop, fight), and tabs (`world / skills / actions / journal / settings`).
- Keep dialogue beats concise (1–3 sentences + 2–4 choices) to fit cleanly in the `~300px` top-center budget; leaving the location or entering combat auto-closes non-locked dialogue.

### Unified Task Model (Ink Remnant-Inspired: Loopable vs. Finite)
- **Finite tasks (`repeatable: false`):** Story beats, inspections, sect wing unlocks, one-off lessons, bribing Old Servant Zhou, named duels. Auto-vanish when completed; generate **zero boredom** (or drain boredom).
- **Loopable tasks (`repeatable: true`):** Straw-dummy drills, meditation, chores, gathering, grinding easy mobs.
- **Concurrency rule:** One active foreground focus at a time (either a timed sect task *or* combat; switching cancels/pauses the other).

### Declarative Progression Graph, Requirements & "Trials"
- Full working architecture draft in [STATE_GRAPH_DESIGN.md](STATE_GRAPH_DESIGN.md).
- **Trials** (e.g., *Outer Disciple Application*, *Foundation Establishment Breakthrough*): deterministic non-RNG milestones with an absolute minimum completion `%` to pass (e.g. `50%`) and tiered outcomes at higher `%` (`cumulative` tiers like `50% / 70% / 90% / 100%` or `grade` tiers like `Flawed / Mortal / Earth / Heaven` permanent foundation buffs/debuffs).
- **Auto-generated dev state-graph visualizer** built directly from `ContentPack` (never hand-maintained separately) plus cycle/reachability verification in `verifier.ts`.

---

## 2. Core Mechanic: Boredom Bar *(Currently Shelved)*

### Core Concept
- Every repeated action/encounter starts with **0 boredom gain**, then gradually ramps up boredom the more repetitively the player performs it.
- **Threshold bands (initial draft):**
  - `<= 25%` Boredom (**Engaged / Fresh**): minor bonus to EXP / skill-EXP gain.
  - `26% – 50%`: neutral / harmless.
  - `51% – 99%`: progressively higher stamina/energy cost and/or reduced EXP & skill-EXP gain.
  - `100%`: severe penalty on boring actions (draft ceiling: `2x` stamina cost, up to `-100%` EXP / skill-EXP gain).
- **Activity-specific boredom rates:**
  - Direct drills, straw-dummy combat, and prolonged meditation accumulate boredom *much* faster than live combat or varied activities.
- **Per-activity repetition soft-cap (`completedCount`):**
  - Every unique action and enemy encounter tracks an internal lifetime completion count.
  - Past a threshold (e.g., 1,000 kills of a specific beast), boredom onset speeds up or gains a small multiplier for that specific activity.

### Design Refinements & Tensions to Resolve
1. **Idle/AFK compatibility vs. `-100%` brick wall:**
   - Hard `-100%` EXP at 100% boredom risks frustrating Proto23-style players who enjoy overnight/AFK grinds.
   - *Candidate fix:* Distinguish **rote training** (can drop near `0%` EXP—enforcing the title's premise!) from **real combat** (decays to a non-zero floor like `35–50%` EXP rather than `0%`, while low boredom grants a generous `1.5x` "Fresh" bonus—WoW Rested-XP framing).
2. **Real combat as the *antidote* to boredom:**
   - Make fighting dangerous / equal-or-higher-rank / novel enemies **drain** boredom ("Thrill / Adrenaline"), while only trivial/outleveled or past-soft-cap enemies raise it. Sharpens the narrative contrast: *training bores you; real fights wake you up.*
3. **Proto23-style hooked skills from high boredom:**
   - High boredom can grant XP to thematic skills (e.g., `Autopilot` / `Zoning Out` raising the high-boredom EXP floor for later idle play, or `Cutting Corners` / `Mischief` unlocking shortcuts and side events).
4. **Preventing 2-action ping-pong exploits:**
   - Track per-activity staleness separately from (or feeding into) the global boredom bar, so swapping between just two stale actions doesn't infinitely reset boredom.
5. **Material-farming trap on lifetime soft-caps:**
   - Ensure per-enemy soft-caps only accelerate boredom for EXP/skill-EXP—never nerfing loot drop rates—so later crafting/alchemy mat farms aren't permanently bricked.

---

## 3. Story Structure & World Areas

### Chapter 0: Servant Prologue *(In Active Build)*
- Player begins as a servant before entering/advancing into the outer sect.
- Future Ch.0 wiring reminders:
  - Add a way to borrow a replacement `Borrowed Broomstick` once Mu stops guarding it after `Bored already?`.
  - Once calendar/days return, convert `Tidy the Courtyard` into a daily repeatable quest at the Servant Labor Hall.

### Chapter 1: Within the Sect (`Mortal -> Qi Sensing -> Qi Gathering`)

### Narrative Arc
- Near the start, the player is railroaded into **Lecture Hall -> Cultivation Lessons** and learns they have **poor talent for conventional cultivation / meditation** (slow gains, fast boredom).
- Later, through exploration or forced encounters, they discover they absorb Qi / grow skills far more effectively through **actual combat**.

### Sect Locations & Features
- **Outer Courtyard — Living Quarters**
  - Rest, recover HP/Energy, safe respawn hub.
  - **Hint NPC ("Old Servant Zhou"):** Seems to know far more than an ordinary servant. Gifting him a cheap **Plum Wine** gets him tipsy and drops contextual hints on what to pursue next (scales dynamically with current progression flags/realm!).
- **Training Grounds**
  - *Training Dummies* (very high boredom rate; early onboarding + contrast point).
  - *Combat Lessons* (structured sparring / basics).
- **Lecture Halls**
  - *Cultivation Lessons* (early narrative hook revealing low meditation talent).
  - *General Lectures* (lore + misc mechanical tooltips/hints).
  - *Hire a Tutor* (money sink: yields moderate EXP or skill-EXP **without increasing boredom**—great synergy with coin income!).
- **Mission Hall**
  - Posted repeatable and one-off sect quests awarding **Contribution Points** (and mortal coins / items).
- **Scripture Pavilion**
  - Choose / redeem martial & cultivation techniques unlocked via:
    - Tournament placements
    - Realm breakthroughs
    - Elder favor
    - Redeemed Sect Contribution Points
- **Tournament Hall**
  - Locked most days; opens on scheduled **Tournament Days** driven by the existing `TimeSystem` calendar (e.g., specific day of month/season, with countdown/announcement!).
- **Craft & Gathering Pavilions (Flesh Out Later)**
  - *Alchemy Pavilion*
  - *Forging Pavilion*
  - *Herb Garden*
- **Sect Outskirts — Mortal Market** *(working name)*
  - Buy cheap goods (like Plum Wine for Old Servant Zhou), mortal gear, snacks, sell monster drops.
  - *Name candidates to consider:* Foot-of-Mountain Bazaar, Lower Ward Market, Dust-Realm Fair, Mountain Gate Town, Outer Gate Stalls, Green Willow Market.

### Navigation & Progressive Unlocking (To Design Cleanly)
- With 9+ sect locations, flat linear `=>` links between every room become tedious fast.
- **Proposed pattern:**
  - A **Sect Grounds Hub** (or grouped compact directory in the World panel) where locations unlock progressively as flags/quests trigger (unseen areas hidden or `???????`).
  - Keep 1-click travel between unlocked sect wings (optional small travel time / energy cost or instant inside the sect) + a persistent quick-return to **Living Quarters**.
  - Group sub-wings cleanly: *Inner/Core Sect* (Lecture Halls, Scripture Pavilion, Tournament Hall, Mission Hall) · *Practice & Craft* (Training Grounds, Alchemy, Forging, Herb Garden) · *Outer* (Living Quarters, Mountain Gate / Mortal Market).

---

## 4. Economy & Currencies

- **Mortal Currency:** Copper / Silver / Gold (`100 copper = 1 silver`, `100 silver = 1 gold`) — already modeled in `player.wealth`. Used in Mortal Market, hiring tutors, cheap items like Plum Wine.
- **Spirit Stones:** Cultivator-grade currency (`player.spiritStones` or generic `currencies: Record<CurrencyId, number>` map in `PlayerState`!). Used for cultivation pills, higher-tier gear, Spirit Pavilion exchanges, and breakthroughs.
- **Sect Contribution Points:** Faction-specific ledger earned in the **Mission Hall** and spent at the **Scripture Pavilion** / sect Quartermaster.
- *Engine improvement note:* When implementing currencies, refactor `player.wealth` into a generic `currencies` map (`mortal`, `spiritStones`, `sectContribution`) so new realm/faction currencies take 1 line to add and render progressively as you first earn them!

---

## 5. Dialogue & Journal Architecture (Ink Remnant + Skipper-Proof)

Combining *Ink Remnant*'s branching dialogue and dynamic hints with skipper-proof signposting:

- **First-class `DialogueDef` with `entry(ctx)` & state-gated choices:**
  - Single NPC definition selects its entry node dynamically (`first_meeting` vs `hub` vs `special_event`), so NPCs never suffer plot amnesia on repeat visits.
  - Timeless lore/reminder topics loop cleanly back to the NPC hub; one-off plot/purchase/unlock branches use `once` or `visible(ctx)` guards and vanish once resolved.
  - Choices can optionally pair the spoken line with brief internal subtext (Ink Remnant style).
- **Dedicated persistent `dialogueLog` buffer + Message Log filter:**
  - Dialogue lines print into both the main chronological Message Log *and* a dedicated `dialogueLog` ring buffer (~150 entries, persisted in `SaveDataV1`).
  - A `dialogue` filter toggle in the Message Log shows `dialogueLog` directly, so combat/loot ticks never evict NPC dialogue.
- **Journal tab (`Active Threads / Hints` + `Re-Read Notes`):**
  - *Skipper-proof active summary:* Concrete next step + **location** + progress counter (e.g., `Bring Plum Wine to Old Servant Zhou (Living Quarters) - 0/1`), plus Ink-Remnant-style dynamic **Hints** that auto-appear/vanish as prerequisites change (housing Old Servant Zhou's drunk hints cleanly).
  - *Permanent `Re-Read` notes:* Important lore/mechanics learned in one-time scenes remain re-readable without re-triggering past plot scenes.
- **Skipper-proof visual signposting:**
  - Color-highlight key nouns inside dialogue using the 15-color palette (locations in deep jade `#3d757a`, items/targets in cinnabar `#8c2a37`, NPCs/mechanics in bronze `#9e632f`).
  - Unobtrusive `[!]` (unread important dialogue / available quest) and `[?]` (ready for turn-in) markers on NPCs and sect locations.

---

## 6. Pending UI & Infrastructure Queue

- [x] Lock in final font (`Kosugi`, Apache 2.0), remove temporary `fontTester.ts` + `assets/fonts/test/`.
- [x] Create `Straasza/idwtt` repo on GitHub, enable Pages (`Source: GitHub Actions`), and deploy live to `https://straasza.github.io/idwtt/`.
- [x] Disable clock mechanic & hide clock header (`enableClock: false`) while keeping silent ticks.
- [ ] Storyboard Chapter 0 (Servant Prologue).
- [ ] Build `DialogueDef` + Top-Center Encounter panel + `dialogueLog` filter + unified `Task` (`loopable`/`finite`).
- [ ] Future UI flourishes (see `UI_PHILOSOPHY.md`): pixel corner ticks, custom 16×16 pixel sprites, touch-device tooltip drawer.
