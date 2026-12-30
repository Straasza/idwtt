# Influences — I Don't Want to Train!

Reference touchstones to revisit as we flesh out mechanics, pacing, UI, and world-building.

---

## 1. Xianxia Webnovels
- **Why it's here:** Core setting, realm structure (`Mortal -> Qi Sensing -> Qi Gathering -> ...`), sect life (Lecture Halls, Mission Hall, Scripture Pavilion, Tournaments, Elders, Spirit Stones), and the genre tropes we're both leaning into and subverting (poor meditation talent, combat-driven breakthroughs, seemingly ordinary "Old Servant Zhou" types).
- **Elements to mull over:**
  - Meaningful qualitative jumps at realm breakthroughs (not just +10% stats—new mechanics, new currencies like Spirit Stones, new sect privileges).
  - Sect politics, face/reputation, periodic tournaments tied to the in-game calendar, and unexpected mentors/encounters.
- **Trap to avoid:** Endless flat stat inflation without changing *how* you play between realms.

---

## 2. Proto23 (`https://23html.github.io/`)
- **Why it's here:** Primary structural & mechanical inspiration—panel layout, in-game clock/seasons/weather, HP/EXP/Energy efficiency loop, body-part/speed-multihit combat, and the magic of **weird hooked skills** (getting XP for every mundane or painful thing you do, with milestone perks and titles).
- **Elements to mull over:**
  - Progressive UI discovery (`???????` tabs, hidden skills that only appear when triggered).
  - Turning negative states or odd habits into progression vectors (e.g., high boredom leveling quirky skills).
  - High information density and zero hand-holding.
- **Trap to avoid:** Unclear dead-end progress walls with zero in-world signposting (which is where Old Servant Zhou + Plum Wine hints help).

---

## 3. Yet Another Idle RPG (`https://miktaew.github.io/yet-another-idle-rpg/`)
- **Why it's here:** The most prominent Proto23-descended idle RPG; strong engineering & progression lessons.
- **Elements to mull over:**
  - `totalXp`-backed skill leveling (already adopted in our engine so curve tweaks don't break saves).
  - Combat stances, activities, crafting/component assembly, market saturation, and reputation systems.
  - Static content integrity verification (`verifier.ts`, already adopted).
- **Trap to avoid:** Letting system sprawl (dozens of crafting sub-menus, stances, and timers) overwhelm early-game clarity.

---

## 4. Ascendant Dao (`https://ascendantdao.com/`)
- **Why it's here:** Modern text-based Xianxia cultivation idle/simulation with long-arc realm progression.
- **Elements to mull over:**
  - Cultivation foundations, risky breakthroughs / tribulations, spirit roots, physiques, body-forging vs. spellcraft, and Dao fusion.
  - Living-world touches: independent NPCs / sect rivals progressing on their own clocks, ranking steles, and periodic challenges.
  - Thoughtful offline/background progression handling.
- **Trap to avoid:** Heavy wall-of-text simulation menus that dilute the snappy Proto23 moment-to-moment loop.

---

## 5. Arkivia (`https://just-pointless.github.io/arkivia/`)
- **Why it's here:** Solo-made, Proto23-inspired minimalist text RPG with clean handmade pixel art and explicit mobile support.
- **Elements to mull over:**
  - Exploration/walking feel and tight equipment/tool/accessory loops.
  - Keeping a minimalist, unmistakably human-crafted UI feel (no AI bloat) while planning cleanly for a future mobile layout.
  - Using small, handmade pixel sprites sparingly where they add real charm.

---

## 6. Ink Remnant (`https://not-a-hat.itch.io/ink-remnant`)
- **Why it's here:** Primary inspiration for **story-driven unfolding structure**, branching dialogue, and finite-vs-loopable task pacing.
- **Elements to mull over:**
  - **Unified `Task` (`repeats: true` vs `false`):** Loopable gathering/practice/automation tickers alongside finite story beats, upgrades, inspections, and unlocks that cleanly disappear once completed.
  - **Branching dialogue without plot amnesia:** One-off intro scenes swap cleanly into ongoing topic hubs (`~ Mid` -> `=> Mid`) with state-gated branches (`[if ...]`), plus `Re-Read` lore notes in the Journal.
  - **Journal Hints as signposting:** Dynamic hint entries appear and vanish automatically based on progression state—keeping players oriented without a bloated MMO quest log.
- **Trap to avoid:** Authoring-scope bloat (700+ bespoke files) when combined with Proto23's combat/loot depth—keep early chapters tightly scoped.

---

## 7. Pokémon Mainline Games
- **Why it's here:** Surprisingly strong lessons for pacing, combat readability, and "I'd rather fight than drill" RPG progression.
- **Elements to mull over:**
  - **Type / elemental matchup clarity:** Clean, memorable rock-paper-scissors combat advantages that reward swapping tactics/techniques instead of pure stat-checking.
  - **Move / technique slots (4-slot / limited loadout):** Choosing a small active set of techniques from the Scripture Pavilion creates real build decisions instead of passive-buff soup.
  - **Region / gym-style milestones:** Clear chapter checkpoints (Sect Tournament, Elder tests, rival battles) where you test your build against named opponents with distinct teams/styles, not just infinite generic mobs.
  - **Discovery & secret hints:** Quirky NPCs in towns/living quarters dropping oblique clues that reward curiosity.
