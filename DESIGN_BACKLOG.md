# Design Backlog — I Don't Want to Train!

Working design scratchpad for mechanics, world structure, economy, and progression.
Nothing here is locked in code yet—items move into `src/engine/` and `src/content/` once refined.

---

## 1. Core Mechanic: Boredom Bar (Novelty / Anti-Rote Training)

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

## 2. Chapter 1: Within the Sect (`Mortal -> Qi Sensing -> Qi Gathering`)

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

## 3. Economy & Currencies

- **Mortal Currency:** Copper / Silver / Gold (`100 copper = 1 silver`, `100 silver = 1 gold`) — already modeled in `player.wealth`. Used in Mortal Market, hiring tutors, cheap items like Plum Wine.
- **Spirit Stones:** Cultivator-grade currency (`player.spiritStones` or generic `currencies: Record<CurrencyId, number>` map in `PlayerState`!). Used for cultivation pills, higher-tier gear, Spirit Pavilion exchanges, and breakthroughs.
- **Sect Contribution Points:** Faction-specific ledger earned in the **Mission Hall** and spent at the **Scripture Pavilion** / sect Quartermaster.
- *Engine improvement note:* When implementing currencies, refactor `player.wealth` into a generic `currencies` map (`mortal`, `spiritStones`, `sectContribution`) so new realm/faction currencies take 1 line to add and render progressively as you first earn them!

---

## 4. Dialogue & Quest Architecture (Dialogue-Heavy & Skipper-Proof)

Unlike Proto23 (ephemeral click-through callbacks) and YAIR (flat `Textline` topic menus sharing the rolling combat log), *I Don't Want to Train!* will treat dialogue and quests as first-class systems that stay navigable even if a player skims or skips dialogue:

- **First-class `DialogueGraph` engine primitive (separate from `SceneDef`):**
  - Clean node graphs (`speaker`, `text`, `choices[]`, `onEnter`, optional `journalNote`, `once`) so multi-beat scenes, banter, and Lecture Hall railroading don't need YAIR-style `locks_lines` boilerplate.
  - NPC root nodes double as topic hubs (including `"Remind me..."` options for active quests).
- **Dedicated persistent `dialogueLog` buffer + Message Log filter:**
  - Dialogue lines print into both the main chronological Message Log *and* a dedicated `dialogueLog` ring buffer (~150 entries, persisted in `SaveDataV1`).
  - Adding a `dialogue` filter toggle to the Message Log shows `dialogueLog` directly, so combat/loot ticks never evict NPC dialogue.
- **Two-layer Quests / Journal panel:**
  - *Always-visible skipper-proof top line:* Concrete next step + **location** + progress counter (e.g., `Bring Plum Wine to Old Servant Zhou (Living Quarters) - 0/1`).
  - *Expandable Notes / Rumors drawer:* Automatically records key NPC quotes and Old Servant Zhou's tips without cluttering active quest rows.
- **Skipper-proof visual signposting:**
  - Color-highlight key nouns inside dialogue using the 15-color palette (locations in deep jade `#3d757a`, items/targets in cinnabar `#8c2a37`, NPCs/mechanics in bronze `#9e632f`).
  - Unobtrusive `[!]` (unread important dialogue / available quest) and `[?]` (ready for turn-in) markers on NPCs and sect locations.

---

## 5. Pending UI & Infrastructure Queue

- [x] Lock in final font (`Kosugi`, Apache 2.0), remove temporary `fontTester.ts` + `assets/fonts/test/`.
- [ ] Create `Straasza/idwtt` repo on GitHub, enable Pages (`Source: GitHub Actions`), and push `main` (workflow already added in `.github/workflows/deploy-pages.yml`).
- [ ] Future UI flourishes (see `UI_PHILOSOPHY.md`): pixel corner ticks, custom 16×16 pixel sprites, touch-device tooltip drawer.
