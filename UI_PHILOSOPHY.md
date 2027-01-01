# UI Philosophy — I Don't Want to Train!

Reference notes governing visual design, density, typography, and micro-copy for this project.
Goal: an authentic **old-school browser RPG** (Proto23 / 2000s web-RPG density & tactile feel) dressed in a disciplined **15-color Xianxia ink, lacquer, jade, and parchment palette**, with zero modern "vibecoded SaaS dashboard" tells.

---

## 1. Strict 15-Color Palette Discipline

All colors must come from the indexed Xianxia palette below. Do **not** introduce arbitrary Tailwind hexes, translucent `rgba()` glassmorphism, soft inner glows, or `border-radius`.

| Token | Hex | Role |
|---|---|---|
| `--page-bg` | `#4d5d66` | Default Dusty Slate page backdrop (user-switchable in Settings: Dusty Slate, Pale Mist, Warm Stone, Soft Paper, Jade Mist, Deep Teal) |
| `--ink-teal` | `#233e4c` | Panel headers, tab bars, and inventory filter bars (pairs cleanly with Cinnabar active tabs) |
| `--ink` | `#191924` | Primary calligraphy ink text, bar troughs, tooltip background |
| `--parchment` | `#f5ebd7` | Primary window surface (World, Stats, Inventory, Message Log chronicle) |
| `--parchment-aged` | `#d7c8b0` | Secondary surface, item slots, alternating stripes, utility strip |
| `--walnut` | `#663524` | Outer hard window borders (2–3px solid) and structural dividers |
| `--bronze` | `#9e632f` | Inner trim, subtle hairline separators, hover accents, EXP bar shade |
| `--cinnabar` | `#8c2a37` | Name/title plaques, danger headers, enemy hits, HP bar shade |
| `--vermilion` | `#c7473d` | HP bar core fill, critical/warning emphasis |
| `--peach` | `#f0a884` | HP bar top pixel bevel, warm highlight on dark surfaces |
| `--jade-deep` | `#3d757a` | Secondary plaques, active tabs/choices, Energy bar shade, skill accents |
| `--jade` | `#5da899` | Energy/Qi bar core fill, positive status |
| `--celadon` | `#98d9b8` | Energy/Qi bar top pixel bevel, bright jade text on dark ink |
| `--gold` | `#d1a040` | EXP/Skill bar core fill, lacquer plaque trim, loot/currency highlight |
| `--gold-pale` | `#f5e493` | EXP/Skill bar top pixel bevel, active plaque text on dark surfaces |

### Surface & Border Rules
- **Zero `border-radius`** everywhere. Corners are crisp 90-degree edges.
- **Zero soft shadows / glows.** Only hard 0-blur pixel offsets (e.g., `6px 6px 0 #191924` on floating tooltips).
- **3-band stepped pixel bevels** on resource bars (top highlight strip, solid core, bottom shade strip inside a `#191924` walnut-framed trough)—no blurry gradients and no CSS `transition` easing (`transition: none`). Bars snap mechanically on each tick.

---

## 2. Typography & Visual Hierarchy

- **Font:** Self-hosted `Kosugi` (Apache 2.0, stored in `assets/fonts/Kosugi-Regular.ttf`) with fallback `"MS Gothic", "MS PGothic", sans-serif`. Motoya Japanese gothic typeface closely matching Windows `MS Gothic` / classic Japanese web RPGs, crisp at `15px` across Windows, Linux, macOS, and Android, with full CJK support (`月火水木金土日`) and zero overlap with terminal-pixel `VT323` vibecoded aesthetics.
- **Line-height:** Tight (`1.22`), matching classic dense browser RPG tables.
- **No bold spam:** Hierarchy comes from lacquer plaques, borders, color, and alignment—not `<strong>` or oversized headings.
- **Terse raw labels:** Lowercase stat/bar labels (`hp:`, `exp:`, `energy:`, `rank:`, `lvl: 1 'Title'`), normal un-spaced panel headers (`Message Log`, `Skills`, `Journal`), zero typographic middots (`·`) or em-dashes (`—`).

---

## 3. Information Density & Interaction Idioms

Favor scannable 1-line strips over tall "SaaS cards" with inline buttons:
- **Skills:** 1-line 3-column table strip (`Name  lvl: 3 | exp: 12/50 | [stepped gold bar]`). Each skill has **one canonical name** everywhere (log, skill strip, tooltips, perks)—flavor belongs in `description`, never a second alternate name. Full descriptions and next milestone perks live strictly in the hover tooltip.
- **Inventory:** 1-line color-coded rows (category encoded by ink color). Clicking the row directly uses or equips it. Equipped gear shows a tight hard-edged `E` tag; discard `x` appears on hover (with a touch-friendly fallback when we port to mobile).
- **Choices & Actions:** Compact horizontal strips separated by 1px hairline dividers, using typographic direction markers (`=>`, `<=`) instead of icons.
- **Tooltips:** High-contrast `#191924` ink box framed in walnut and gold, carrying all stat breakdowns, durability, flavor text, and perk previews so primary panels stay clean.

---

## 4. Progressive Discovery & Minimal Chrome

- **No hand-holding:** No "Tip: ..." welcome banners, no instructional empty states ("Head to the Courtyard to..."). Empty views stay blank or say a terse `Nothing here yet`.
- **Progressive tab reveal:** Unseen tabs (`skills`, `actions`, `journal`) display as `???????` until the player unlocks something in that category (with a dev/settings toggle or console helper `window.__game` when testing).
- **Pinned bottom utility strip:** A slim aged-parchment footer bar (`save | load | Autosave [ ] | v0.1 | delete save`) keeps persistence accessible without crowding the main panels. Export/Import and layout/theme preferences live under `settings`.
- **No OS color emoji:** Never decorate chrome with standard Unicode color emoji (`⚔️`, `🧪`, `✨`). Stick to crisp typographic punctuation (`=>`, `<=`, `∥`, `●`, `×`, `[X]`) or future `image-rendering: pixelated` sprites.

---

## 5. System Voice & Copy Cadence

- Routine combat, EXP, and level-up log lines stay terse and dry without exclamation-mark inflation (`You hit Straw Dummy for 4`, `Leveled Up 2`, `Skill 'Brawling' Leveled Up: 2`).
- Reserve color emphasis and dramatic phrasing for genuine breakthroughs, rare drops, and milestones.

---

## 6. Panel Roles, Narrative Framing & Desktop-First Architecture

- **Top-Center (Active Entity — "Who is in front of you"):**
  - Shared slot for **Combat** (Cinnabar `#8c2a37` plaque) and **NPC Dialogue** (Deep Jade `#3d757a` plaque); blank when no specific person, crowd, or enemy has your focus.
  - Owns the active speaker's speech (`"..."`), stage directions performed by the **active speaker** (`*Mu turns toward the yard...*`, `*Old Bai is hunched over...*`), and **instant** conversational replies or item handovers (`> YES`, `> I finished sweeping`, `> *Give 1x Plum Wine*`).
- **Bottom-Center (Place & World State — "Where you are & what you can do"):**
  - Owns ambient room prose, speakerless situational/event beats (`.. zzz...`, `*THWACK*`, one-time world changes like `"Courtyard swept!..."`), progressive tabs (`world / skills / actions / journal / settings`), and every action that **starts an interaction, takes time, or changes location/activity** (`Talk to <NPC>`, `=> Follow Mu`, `Sweep`, `Rest`, `Gossip`, `=> Travel`).
- **Tie-breaker rules (default unless explicitly overridden):**
  1. *Duration bar or location/activity change?* → **Bottom-Center**, even when reacting to dialogue (e.g., `=> Follow Mu`).
  2. *Instant verbal reply or item handover to the active speaker?* → **Top-Center** dialogue option.
  3. *Background NPC doing something while someone else is speaking?* → **Bottom-Center** observation (e.g., Mu glaring while Steward Hu speaks).
  4. *Never duplicate narrative across both boxes on the same beat* (leave Bottom-Center description blank `""` when Top-Center carries the beat).
- **Layout:** Design density and panel proportions for desktop first, anchored via CSS Grid named areas (`classic` and `stats-right` presets in `style.css`).
- **Mobile readiness:** Preserve clean responsive stacking below `980px` and ensure core actions never require hover alone (clicking a row acts; hover-only affordances like tooltips/discard can gain touch-friendly equivalents in a dedicated mobile pass).

---

## Future Flourishes (Not Yet Implemented)

- **Pixel corner ticks / brackets:** Subtle stepped corner ornaments on main panels and plaques (inspired by the `Dialog box` and `Portrait frame` corners in the Xianxia sprite sheet).
- **Custom 16×16 pixel sprites:** Bagua gems, gourds, yin-yang click/status icons, and weapon/item category icons rendered with `image-rendering: pixelated` using the exact 15-color palette.
- **Mobile touch polish:** Tap-to-inspect / long-press tooltip drawer and touch-visible discard toggle for small viewports.
