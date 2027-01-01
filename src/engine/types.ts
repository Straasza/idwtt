/**
 * Core domain types for the headless incremental RPG engine.
 *
 * Design rule: Nothing in `src/engine/` hardcodes content IDs (skills, items,
 * scenes, quests, etc.). Content plugs into the engine through declarative
 * definitions, event hooks, and the modifier pipeline.
 */

export type DamageClass = "slash" | "pierce" | "blunt";
export type ElementType = "none" | "air" | "earth" | "fire" | "water" | "light" | "dark";
export type AttackStat = "physical" | "magic";

export type EquipSlot =
  | "weapon"
  | "shield"
  | "head"
  | "body"
  | "leftArm"
  | "rightArm"
  | "legs"
  | "accessory1"
  | "accessory2"
  | "accessory3";

export const ARMOR_TARGET_SLOTS: readonly EquipSlot[] = [
  "head",
  "body",
  "leftArm",
  "rightArm",
  "legs",
] as const;

export const ALL_EQUIP_SLOTS: readonly EquipSlot[] = [
  "weapon",
  "shield",
  "head",
  "body",
  "leftArm",
  "rightArm",
  "legs",
  "accessory1",
  "accessory2",
  "accessory3",
] as const;

export type ItemCategory = "weapon" | "armor" | "shield" | "accessory" | "consumable" | "material" | "key";
export type WeaponType = "unarmed" | "sword" | "axe" | "knife" | "polearm" | "hammer" | "staff" | "bow";

export type Season = "spring" | "summer" | "autumn" | "winter";
export type WeekdayFormat = "long" | "short" | "jp";

export type LogTone =
  | "info"
  | "combat"
  | "playerHit"
  | "enemyHit"
  | "miss"
  | "crit"
  | "exp"
  | "skill"
  | "perk"
  | "loot"
  | "quest"
  | "warning"
  | "system";

export interface LogEntry {
  id: number;
  timestamp: string;
  text: string;
  tone: LogTone;
  isCombat: boolean;
}

/** Numeric modifiers that skills, titles, gear, actions, and effects can contribute. */
export type ModifierTarget =
  | "str"
  | "agl"
  | "int"
  | "spd"
  | "hpMax"
  | "energyMax"
  | "energyDrain"
  | "energyEfficiencyBonus"
  | "energyFloorBonus"
  | "expGain"
  | "skillExpGain"
  | "critChance"
  | "critPower"
  | "damageDealt"
  | "damageTaken"
  | "hitChance"
  | "dodgeChance"
  | "luck"
  | "unarmedPower"
  | "shopDiscount";

export interface Modifier {
  target: ModifierTarget;
  /** Applied before percentages. */
  flat?: number;
  /** Additive percentage (e.g., 0.05 = +5%). */
  addPct?: number;
  /** Multiplicative scalar (e.g., 1.2 = ×1.2). */
  mult?: number;
  /** Optional debug/UI source label. */
  source?: string;
}

export interface AffinityMap {
  elements?: Partial<Record<ElementType, number>>;
  classes?: Partial<Record<DamageClass, number>>;
}

export interface BaseStats {
  str: number;
  agl: number;
  int: number;
  spd: number;
  hpMax: number;
  energyMax: number;
}

export interface DerivedStats extends BaseStats {
  weaponStr: number;
  weaponInt: number;
  equipAgl: number;
  critChance: number;
  critPower: number;
  dodgeChance: number;
  energyDrainPerTick: number;
  efficiency: number;
  expGainMult: number;
  luck: number;
  powerRank: number;
  damageDealtMult: number;
  damageTakenMult: number;
  hitBonus: number;
  unarmedPower: number;
}

export interface StatGrowthPotential {
  hp: number;
  str: number;
  agl: number;
  int: number;
}

export interface RevealedPanels {
  encounter: boolean;
  player: boolean;
  inventory: boolean;
  log: boolean;
}

export interface DialogueLine {
  text: string;
  kind: "speech" | "narration" | "mixed";
}

export interface DialogueOption {
  id: string;
  label: string;
  tone?: "default" | "danger";
  action: (ctx: EngineContext) => void;
}

export interface ActiveDialogue {
  dialogueId?: string;
  speaker: string;
  lines: DialogueLine[];
  canEnd: boolean;
  choices?: DialogueOption[];
}

export interface ItemStackSpec {
  itemId: string;
  amount?: number;
}

/**
 * Single-source-of-truth executable progression effects shared by SceneChoice,
 * DialogueChoiceDef, `engine.ts`, `verifier.ts`, and `graph.ts`.
 */
export interface EffectBlock {
  moveToScene?: string | { sceneId: string; keepDialogue?: boolean };
  giveItems?: ItemStackSpec[];
  removeItems?: ItemStackSpec[];
  giveWealth?: number;
  spendWealth?: number;
  startQuest?: string | { questId: string; initialProgress?: Record<string, number> };
  completeQuest?: string;
  enterArea?: string;
  /** Opens a registered DialogueDef by ID. */
  openDialogue?: string;
  closeDialogue?: boolean;
  attemptTrial?: string;
  unlockAction?: string;
  /** Unlocks one or more skills directly at a fixed minimum level (default Lv.1, e.g. reading a skill book). */
  unlockSkills?: Array<{ skillId: string; level?: number }>;
  log?: { text: string; tone?: LogTone };
  /** Optional combat/progression annotation for the dev state-graph visualizer. */
  difficultyNote?: string;
}

export interface DialogueVariant {
  /** First matching variant selects the greeting lines (omit for fallback). */
  when?: Requirement;
  lines: DialogueLine[];
}

export interface DialogueChoiceDef {
  id: string;
  label: string;
  tone?: "default" | "danger";
  showWhen?: Requirement;
  hideWhen?: Requirement;
  require?: RequirementSpec[];
  effects?: EffectBlock;
  /** Optional TypeScript escape hatch for dynamic/custom logic after `effects`. */
  action?: (ctx: EngineContext) => void;
}

/**
 * Declarative NPC dialogue node/hub stored in `ContentPack.dialogues`.
 * Executed by `engine.openDialogueDef(id)` and inspected directly by `verifier.ts` & `graph.ts`.
 */
export interface DialogueDef {
  id: string;
  speaker: string | ((ctx: EngineContext) => string);
  /** Optional static speaker label for the dev state-graph visualizer when `speaker` is dynamic. */
  graphSpeaker?: string;
  /** Cosmetic NPC dialogue can be filtered out in the dev state-graph visualizer. */
  cosmetic?: boolean;
  /** Whether the player can dismiss with END (default true). */
  canEnd?: boolean;
  /** Append lines when same speaker is already open (default true). */
  appendIfSameSpeaker?: boolean;
  /** Static lines for simple beats. */
  lines?: DialogueLine[];
  /** State-gated greeting variants (first match wins). */
  variants?: DialogueVariant[];
  /** Dynamic line generator escape hatch (e.g. seeded random gossip, contextual hints). */
  dynamicLines?: (ctx: EngineContext) => DialogueLine[];
  /** Declarative branching dialogue options. */
  options?: DialogueChoiceDef[];
}

export interface ActiveTask {
  sceneId: string;
  choiceId: string;
  label: string;
  durationMs: number;
  elapsedMs: number;
  repeatable: boolean;
  /** Continuous toggle task (runs every simulation tick until stopped; no countdown timer). */
  continuous?: boolean;
  paused: boolean;
}

export type RequirementDisplayMode = "explicit" | "masked" | "hidden";

export type QuestStatus = "active" | "ready" | "completed";

export type Requirement =
  | { kind: "taskDone"; taskId: string; count?: number }
  | { kind: "questStatus"; questId: string; status: QuestStatus }
  | { kind: "questDailyAvailable"; questId: string }
  | { kind: "dialogueSeen"; dialogueId: string }
  | { kind: "trialCompleted"; trialId: string; tierId?: string }
  | { kind: "skillLevel"; skillId: string; level: number }
  | { kind: "enemyDefeated"; enemyId: string; count?: number }
  | { kind: "areaCleared"; areaId: string }
  | { kind: "flag"; key: string; value?: boolean | number | string }
  | { kind: "hasItem"; itemId: string; amount?: number }
  | { kind: "itemEquipped"; itemId: string }
  | { kind: "currency"; currencyId: string; amount: number }
  | { kind: "all"; reqs: Requirement[] }
  | { kind: "any"; reqs: Requirement[] }
  | { kind: "not"; req: Requirement }
  | {
      kind: "custom";
      label: string;
      graphDeps?: string[];
      test: (ctx: EngineContext) => boolean;
    };

export interface RequirementSpec {
  req: Requirement;
  display: RequirementDisplayMode;
  label?: string;
}

export interface TrialFactor {
  id: string;
  req: Requirement;
  weightPct: number;
  display: RequirementDisplayMode;
  label?: string;
  consume?: "never" | "onComplete";
}

export interface TrialTier {
  id: string;
  name: string;
  minPct: number;
  description: string;
  modifiers?: Modifier[];
  onGrant?: (ctx: EngineContext) => void;
}

export interface TrialDef {
  id: string;
  name: string;
  description: string;
  areaName?: string;
  showWhen?: Requirement;
  require?: RequirementSpec[];
  basePct?: number;
  minPassPct: number;
  maxPct?: number;
  tierMode: "cumulative" | "grade";
  factors: TrialFactor[];
  tiers: TrialTier[];
  repeatable?: boolean;
}

export interface TrialCompletionRecord {
  trialId: string;
  scorePct: number;
  gradeTierId: string;
  unlockedTierIds: string[];
}

export interface TrialEvaluation {
  trial: TrialDef;
  visible: boolean;
  canAttempt: boolean;
  scorePct: number;
  minPassPct: number;
  unmetRequired: RequirementSpec[];
  factorResults: Array<{ factor: TrialFactor; met: boolean }>;
  qualifiedTiers: TrialTier[];
  topTier: TrialTier | null;
  completed: TrialCompletionRecord | null;
}

/** Extra reactive graph edge (e.g. ContentPack.setup event hooks like discarding an item). */
export interface GraphHookEdge {
  fromKind: "item" | "task" | "scene" | "quest" | "trial" | "area";
  fromId: string;
  toKind: "scene" | "task" | "dialogue" | "quest" | "trial";
  toId: string;
  label: string;
  dashed?: boolean;
}

export interface PlayerState {
  name: string;
  titleId: string;
  unlockedTitleIds: string[];
  level: number;
  exp: number;
  expToNext: number;
  hp: number;
  energy: number;
  boredom: number;
  alive: boolean;
  wealth: number;
  karma: number;
  baseLuck: number;
  baseCritChance: number;
  base: BaseStats;
  growthPotential: StatGrowthPotential;
  derived: DerivedStats;
  equipment: Record<EquipSlot, string | null>;
  unlockedSlots: Record<EquipSlot, boolean>;
  revealedPanels: RevealedPanels;
  /** Monotonic completion counts for every finished choice/task ID (and `__area:<id>` clears). */
  completedTasks: Record<string, number>;
  /** Named dialogues that the player has seen. */
  seenDialogues: string[];
  /** Completed Trials and their deterministic achieved tiers. */
  completedTrials: Record<string, TrialCompletionRecord>;
  /** Lifetime count of items purchased per finite shop stock slot (`${shopId}:${itemId}`). */
  shopPurchased: Record<string, number>;
  /** Same-day purchase count per daily-restocking shop slot (`${shopId}:${itemId}`). */
  shopDailyPurchased: Record<string, { day: number; count: number }>;
  flags: Record<string, boolean | number | string>;
  statsCounters: PlayerCounters;
}

export interface PlayerCounters {
  ticks: number;
  kills: number;
  deaths: number;
  damageDealt: number;
  damageTaken: number;
  hits: number;
  misses: number;
  dodges: number;
  crits: number;
  itemsUsed: number;
  questsCompleted: number;
  totalExpEarned: number;
  totalSkillLevels: number;
  killsByEnemy: Record<string, number>;
}

export interface InventoryItemInstance {
  uid: string;
  itemId: string;
  amount: number;
  durability?: number;
  maxDurability?: number;
}

export interface ItemDef {
  id: string;
  name: string;
  description: string;
  category: ItemCategory;
  stackable: boolean;
  /** Set false (or use category: "key") to prevent discarding from inventory. */
  discardable?: boolean;
  value: number;
  rarity?: "common" | "uncommon" | "rare" | "epic";
  /** For equipment items */
  equipSlot?: EquipSlot;
  weaponType?: WeaponType;
  attackStat?: AttackStat;
  damageClass?: DamageClass;
  element?: ElementType;
  maxDurability?: number;
  stats?: Partial<{
    str: number;
    int: number;
    agl: number;
    spd: number;
    defense: number;
    critChance: number;
  }>;
  affinities?: AffinityMap;
  modifiers?: Modifier[];
  /** For consumable items */
  restoreHp?: number;
  restoreEnergy?: number;
  applyEffect?: { effectId: string; duration: number; magnitude?: number };
  onUse?: (ctx: EngineContext, item: InventoryItemInstance) => boolean | void;
}

export interface StatusEffectDef {
  id: string;
  name: string;
  description: string;
  kind: "buff" | "debuff" | "neutral";
  badge: string;
  color: string;
  modifiers?: (active: ActiveEffect) => Modifier[];
  onTick?: (ctx: EngineContext, active: ActiveEffect) => void;
  onExpire?: (ctx: EngineContext, active: ActiveEffect) => void;
}

export interface ActiveEffect {
  effectId: string;
  remainingTicks: number;
  magnitude: number;
}

export interface SkillMilestone {
  level: number;
  description: string;
  modifiers?: Modifier[];
  grantTitleId?: string;
  onUnlock?: (ctx: EngineContext) => void;
}

export interface SkillHookRegistration {
  event: keyof GameEvents;
  /** Return XP to award when this event fires (0 or falsy = no XP). */
  xp: (payload: GameEvents[keyof GameEvents], ctx: EngineContext, state: SkillState) => number;
}

export interface SkillDef {
  id: string;
  name: string;
  category: string;
  description: string;
  effectSummary: (level: number) => string;
  /** Optional custom XP curve; defaults to Proto23's curve in EngineRules. */
  xpForNextLevel?: (level: number) => number;
  /** XP needed before the skill appears in the skill list. Default: level >= 1. */
  unlockAtLevel?: number;
  /** Modifiers contributed continuously based on current skill level. */
  getModifiers?: (level: number, ctx: EngineContext) => Modifier[];
  /** Declarative milestones unlocked at specific levels. */
  milestones?: SkillMilestone[];
  /** Declarative event hooks that grant XP to this skill. */
  hooks?: SkillHookRegistration[];
}

export interface SkillState {
  id: string;
  totalXp: number;
  level: number;
  currentXp: number;
  xpToNext: number;
  xpMultiplier: number;
  unlocked: boolean;
  claimedMilestones: number[];
}

export interface TitleDef {
  id: string;
  name: string;
  description: string;
  modifiers?: Modifier[];
}

export interface EnemyDropDef {
  itemId: string;
  chance: number;
  min?: number;
  max?: number;
  condition?: (ctx: EngineContext) => boolean;
}

export interface EnemyDef {
  id: string;
  name: string;
  description: string;
  rank: number;
  level: number;
  expReward: number;
  wealthMin?: number;
  wealthMax?: number;
  stats: {
    hpMax: number;
    str: number;
    agl: number;
    int: number;
    spd: number;
    eva?: number;
    critChance?: number;
  };
  attackStat?: AttackStat;
  damageClass?: DamageClass;
  element?: ElementType;
  affinities?: AffinityMap;
  drops: EnemyDropDef[];
}

export interface EnemyInstance {
  defId: string;
  name: string;
  description: string;
  rank: number;
  level: number;
  expReward: number;
  hp: number;
  hpMax: number;
  str: number;
  agl: number;
  int: number;
  spd: number;
  eva: number;
  critChance: number;
  attackStat: AttackStat;
  damageClass: DamageClass;
  element: ElementType;
  affinities: AffinityMap;
  alive: boolean;
  effects: ActiveEffect[];
}

export interface AreaDef {
  id: string;
  name: string;
  description: string;
  /** Number of encounters before area is cleared; -1 = infinite. */
  size: number;
  enemies: Array<{ enemyId: string; weight: number }>;
  areaDrops?: EnemyDropDef[];
  /** Scene to return to if the player retreats or clears the area. */
  returnSceneId: string;
  isDark?: boolean;
  isIndoors?: boolean;
  onClear?: (ctx: EngineContext) => void;
}

export interface CombatState {
  active: boolean;
  pausedAfterCurrent: boolean;
  areaId: string | null;
  remainingEncounters: number;
  enemy: EnemyInstance | null;
  speedAccumulator: number;
  pendingEnemyCounter: boolean;
}

export interface SceneChoice {
  id: string;
  label: string | ((ctx: EngineContext) => string);
  /** Optional static display label for the dev state-graph visualizer when label is dynamic. */
  graphLabel?: string;
  description?: string;
  tone?: "default" | "combat" | "rest" | "dialogue" | "quest" | "danger";
  /** Optional timed task duration in seconds (0 or omitted = instant action). */
  durationSec?: number;
  /** When true on a timed task, repeats automatically until stopped or unavailable. */
  repeatable?: boolean;
  /** When true, runs continuously on every simulation tick until clicked again to stop (no timer). */
  continuous?: boolean;
  /** When true, hides automatically once completed once (equivalent to hideWhen: taskDone(id)). */
  finite?: boolean;
  /** Declarative visibility gate (evaluated before showing choice). */
  showWhen?: Requirement;
  /** Declarative hide gate (choice hides once true). */
  hideWhen?: Requirement;
  /** Declarative hard usability requirements (greyed-out if unmet). */
  require?: RequirementSpec[];
  /** When true on a choice opening a DialogueDef, prepends `[✓]` / `[!]` / `[?]` quest status badges. */
  showQuestBadge?: boolean;
  /** Declarative progression effects executed by the engine and inspected by verifier & graph. */
  effects?: EffectBlock;
  visible?: (ctx: EngineContext) => boolean;
  enabled?: (ctx: EngineContext) => boolean;
  disabledReason?: string | ((ctx: EngineContext) => string);
  /** Optional custom TypeScript callback executed after `effects`. */
  action?: (ctx: EngineContext) => void;
}

export interface ShopStockEntry {
  itemId: string;
  price: number;
  /** Maximum purchasable stock (-1 or omitted = unlimited). */
  stock?: number;
  /** When set to "daily", stock refreshes automatically at the start of each new calendar day. */
  restock?: "daily";
  showWhen?: Requirement;
}

export interface ShopDef {
  id: string;
  /** Section header shown above stock rows (defaults to "Wares"). */
  title?: string;
  items: ShopStockEntry[];
}

export interface SceneDef {
  id: string;
  /** Parent area containing this location (shown in Top-Center). */
  areaName: string | ((ctx: EngineContext) => string);
  /** Specific location inside the area (shown in Bottom-Center). */
  locationName: string | ((ctx: EngineContext) => string);
  /** Optional static display label for the dev state-graph visualizer when locationName is dynamic. */
  graphLabel?: string;
  /** Optional grouping tag (e.g. "sandbox") for verifier reachability & graph filtering. */
  group?: string;
  isIndoors: boolean;
  isDark?: boolean;
  description: string | ((ctx: EngineContext) => string);
  /** Optional buyable shop inventory rendered inline in Bottom-Center. */
  shop?: ShopDef;
  choices: SceneChoice[];
  onEnter?: (ctx: EngineContext) => void;
  onStayTick?: (ctx: EngineContext) => void;
}

export interface QuestObjectiveDef {
  id: string;
  description: string;
  target: number;
  /** Event that increments progress (return increment amount, 0 = ignore). */
  event: keyof GameEvents;
  progress: (payload: GameEvents[keyof GameEvents], ctx: EngineContext) => number;
}

export interface QuestDef {
  id: string;
  name: string;
  description: string | ((ctx: EngineContext) => string);
  giver?: string;
  objectives: QuestObjectiveDef[];
  rewardSummary: string;
  /** When true, meeting all objectives marks the quest "ready" instead of auto-completing until turned in. */
  manualTurnIn?: boolean;
  /** Makes the quest refresh at the start of a new calendar day once completed (if not currently active/ready). */
  repeatable?: "daily";
  /** When true on a daily quest, omits the `[Daily]` journal tag during the first run (`completions === 0`). */
  hideDailyTagOnFirst?: boolean;
  /** Optional turn-in prompt shown in the Journal once status is "ready". */
  readyHint?: string;
  onReady?: (ctx: EngineContext) => void;
  onComplete?: (ctx: EngineContext) => void;
}

export interface QuestState {
  id: string;
  status: QuestStatus;
  progress: Record<string, number>;
  /** Monotonic count of how many times this quest has been completed. */
  completions: number;
  /** Absolute calendar day (`Math.floor(totalMinutes / DAY_MINUTES)`) of the most recent completion. */
  lastCompletedDay?: number;
}

export interface ToggleActionDef {
  id: string;
  name: string;
  description: string;
  condition?: (ctx: EngineContext) => boolean;
  modifiers?: Modifier[];
  onTick?: (ctx: EngineContext) => void;
}

export interface WeatherTransition {
  to: string;
  weight: number;
  minMinutes: number;
  maxMinutes: number;
  onlyDay?: boolean;
  onlyNight?: boolean;
}

export interface WeatherDef {
  id: string;
  name: string;
  color: string;
  badge?: string;
  isRain?: boolean;
  isSnow?: boolean;
  transitions: Record<Season, WeatherTransition[]>;
}

export interface TimeState {
  totalMinutes: number;
  minute: number;
  hour: number;
  day: number;
  month: number;
  year: number;
  dayOfWeek: number;
  season: Season;
  lunarPhase: number;
  isDay: boolean;
  weatherId: string;
  weatherRemainingMinutes: number;
}

export type PageBgPreset =
  | "dusty-slate"
  | "mist"
  | "warm-stone"
  | "soft-paper"
  | "jade-mist"
  | "deep-teal";

export interface GameSettings {
  ticksPerSecond: number;
  timescaleMinutesPerTick: number;
  weekdayFormat: WeekdayFormat;
  logLimit: number;
  freezeLog: boolean;
  muteCombatLog: boolean;
  layoutPreset: "classic" | "stats-right";
  pageBg: PageBgPreset;
  autosave: boolean;
  revealAllTabs: boolean;
}

export interface GameEvents {
  tick: { totalMinutes: number; inCombat: boolean; sceneId: string };
  idleTick: { sceneId: string };
  dayPassed: { day: number; season: Season };
  weekPassed: { week: number };
  weatherChanged: { from: string; to: string };
  attack: {
    attacker: "player" | "enemy";
    hit: boolean;
    damage: number;
    crit: boolean;
    weaponType: WeaponType;
    attackStat: AttackStat;
    element: ElementType;
    damageClass: DamageClass;
    enemyDefId: string;
    enemyRank: number;
    targetSlot?: EquipSlot;
    unarmoredHit?: boolean;
  };
  playerDodged: { enemyDefId: string; enemyRank: number };
  enemyKilled: { enemyDefId: string; enemyRank: number; areaId: string | null };
  areaCleared: { areaId: string };
  playerDied: { killerDefId: string | null; killerRank: number };
  playerLeveledUp: { level: number };
  skillUnlocked: { skillId: string };
  skillLeveledUp: { skillId: string; level: number };
  skillMilestoneUnlocked: { skillId: string; level: number; description: string };
  itemAdded: { itemId: string; amount: number };
  itemDiscarded: { itemId: string; amount: number };
  itemUsed: { itemId: string; category: ItemCategory };
  itemEquipped: { itemId: string; slot: EquipSlot };
  sceneEntered: { sceneId: string; fromSceneId: string | null };
  questStarted: { questId: string };
  questReady: { questId: string };
  questCompleted: { questId: string };
  trialCompleted: {
    trialId: string;
    scorePct: number;
    gradeTierId: string;
    unlockedTierIds: string[];
  };
  taskCompleted: { sceneId: string; choiceId: string };
  energyEmptyTick: { sceneId: string };
  stateChanged: { reason: string };
  log: LogEntry;
}

/**
 * Overridable core engine formulas and starting defaults.
 * Changing any game balance curve only requires editing rules config.
 */
export interface EngineRules {
  /** When false, calendar/season/weather progression and clock UI are disabled while silent ticks continue. */
  enableClock: boolean;
  /** When false, the Boredom meter is hidden/shelved. */
  enableBoredom: boolean;
  startMinutes: number;
  startSceneId: string;
  respawnSceneId: string;
  startTitleId: string;
  startWeatherId: string;
  /** Initial panel visibility (false = unfolds progressively via revealPanel). */
  initialRevealedPanels: RevealedPanels;
  /** Initial unlocked equipment slots. */
  initialUnlockedSlots: Record<EquipSlot, boolean>;
  baseEnergyDrainPerTick: number;
  startingStats: BaseStats;
  startingGrowthPotential: StatGrowthPotential;
  playerExpForNextLevel: (level: number) => number;
  skillExpForNextLevel: (level: number) => number;
  computeEfficiency: (energy: number, energyMax: number, floorBonus: number, effBonus: number) => number;
  computePowerRank: (player: PlayerState) => number;
}

export interface SaveDataV1 {
  schemaVersion: 1;
  savedAt: string;
  player: {
    name: string;
    titleId: string;
    unlockedTitleIds: string[];
    level: number;
    exp: number;
    hp: number;
    energy: number;
    boredom?: number;
    wealth: number;
    karma: number;
    base: BaseStats;
    growthPotential: StatGrowthPotential;
    equipment: Record<EquipSlot, string | null>;
    unlockedSlots: Record<EquipSlot, boolean>;
    revealedPanels?: RevealedPanels;
    completedTasks?: Record<string, number>;
    seenDialogues?: string[];
    completedTrials?: Record<string, TrialCompletionRecord>;
    shopPurchased?: Record<string, number>;
    shopDailyPurchased?: Record<string, { day: number; count: number }>;
    flags: Record<string, boolean | number | string>;
    statsCounters: PlayerCounters;
  };
  time: {
    totalMinutes: number;
    weatherId: string;
    weatherRemainingMinutes: number;
  };
  skills: Record<string, { totalXp: number; xpMultiplier: number; claimedMilestones: number[] }>;
  inventory: InventoryItemInstance[];
  effects: ActiveEffect[];
  quests: Record<string, QuestState>;
  currentSceneId: string;
  activeDialogue?: ActiveDialogue | null;
  unlockedActions: string[];
  activeActionId: string | null;
  settings: GameSettings;
}

/**
 * Public command/query interface passed to content hooks (skills, scenes, quests, items).
 */
export interface EngineContext {
  readonly player: PlayerState;
  readonly time: TimeState;
  readonly combat: CombatState;
  readonly activeDialogue: ActiveDialogue | null;
  readonly activeTask: ActiveTask | null;
  readonly settings: GameSettings;
  readonly currentSceneId: string;
  readonly inventory: readonly InventoryItemInstance[];
  readonly effects: readonly ActiveEffect[];
  readonly activeActionId: string | null;
  log(text: string, tone?: LogTone, isCombat?: boolean): void;
  clearLogs(keepLast?: number): void;
  random(): number;
  openDialogue(
    speaker: string,
    text: string,
    canEnd?: boolean,
    narration?: string,
    options?: {
      dialogueId?: string;
      appendIfSameSpeaker?: boolean;
      choices?: DialogueOption[];
      lines?: DialogueLine[];
    },
  ): void;
  openDialogueDef(dialogueId: string): boolean;
  executeEffects(effects: EffectBlock): boolean;
  getDialogueQuestBadge(dialogueId: string): string;
  getChoiceLabel(choice: SceneChoice): string;
  closeDialogue(): void;
  evaluateRequirement(r: Requirement): boolean;
  evaluateTrial(trialId: string): TrialEvaluation | null;
  attemptTrial(trialId: string): TrialCompletionRecord | null;
  discardItem(uid: string, amount?: number): boolean;
  isItemDiscardable(itemId: string): boolean;
  getShopStockRemaining(shopId: string, itemId: string): number | null;
  getShopItemPrice(basePrice: number): number;
  buyShopItem(shopId: string, itemId: string, amount?: number): boolean;
  isItemEquipped(itemId: string): boolean;
  revealPanels(panels: Partial<RevealedPanels>): void;
  addBoredom(amount: number): number;
  reduceBoredom(amount: number): number;
  triggerChoice(choiceId: string): boolean;
  cancelTask(): void;
  unlockEquipSlot(slot: EquipSlot): void;
  getSkill(skillId: string): SkillState | undefined;
  getSkillLevel(skillId: string): number;
  giveSkillXp(skillId: string, amount: number, applyMultiplier?: boolean): void;
  unlockSkill(skillId: string, minLevel?: number): boolean;
  giveExp(amount: number, raw?: boolean): void;
  giveWealth(amount: number): void;
  spendWealth(amount: number): boolean;
  giveItem(itemId: string, amount?: number): InventoryItemInstance | null;
  removeItem(uidOrItemId: string, amount?: number): boolean;
  hasItem(itemId: string, amount?: number): boolean;
  useItem(uid: string): boolean;
  equipItem(uid: string, preferredSlot?: EquipSlot): boolean;
  unequipSlot(slot: EquipSlot): boolean;
  applyEffect(effectId: string, durationTicks: number, magnitude?: number): void;
  removeEffect(effectId: string): void;
  hasEffect(effectId: string): boolean;
  heal(amount: number): number;
  restoreEnergy(amount: number): number;
  grantTitle(titleId: string): boolean;
  unlockAction(actionId: string): boolean;
  toggleAction(actionId: string): boolean;
  moveToScene(sceneId: string, options?: { keepDialogue?: boolean }): boolean;
  enterArea(areaId: string): boolean;
  retreatFromCombat(): void;
  startQuest(questId: string, initialProgress?: Record<string, number>): boolean;
  completeQuest(questId: string): boolean;
  isDailyQuestAvailable(questId: string): boolean;
  canStartQuest(questId: string): boolean;
  getQuestState(questId: string): QuestState | undefined;
  setFlag(key: string, value: boolean | number | string): void;
  getFlag(key: string, fallback: boolean): boolean;
  getFlag(key: string, fallback: number): number;
  getFlag(key: string, fallback: string): string;
  recalcStats(): void;
}
