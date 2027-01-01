import { CombatSystem } from "./combat.ts";
import { EffectSystem } from "./effects.ts";
import { EventBus } from "./events.ts";
import { InventorySystem } from "./inventory.ts";
import type { ContentPack } from "./registry.ts";
import {
  evaluateRequirement as evalReq,
  evaluateRequirementSpecs,
  formatRequirementSpec,
  type RequirementNameResolver,
} from "./requirements.ts";
import { Rng } from "./rng.ts";
import { DAY_MINUTES } from "./rules.ts";
import { SceneQuestSystem } from "./scenes.ts";
import { SkillSystem } from "./skills.ts";
import { StatsSystem } from "./stats.ts";
import { formatCalendarTime, TimeSystem } from "./time.ts";
import { TrialSystem } from "./trials.ts";
import {
  ALL_EQUIP_SLOTS,
  type ActiveDialogue,
  type ActiveEffect,
  type ActiveTask,
  type CombatState,
  type DialogueChoiceDef,
  type DialogueLine,
  type DialogueOption,
  type EffectBlock,
  type EngineContext,
  type EquipSlot,
  type GameEvents,
  type GameSettings,
  type InventoryItemInstance,
  type LogEntry,
  type LogTone,
  type Modifier,
  type PlayerCounters,
  type PlayerState,
  type QuestState,
  type Requirement,
  type RevealedPanels,
  type SaveDataV1,
  type SceneChoice,
  type SkillState,
  type TimeState,
  type TrialCompletionRecord,
  type TrialEvaluation,
} from "./types.ts";

function emptyEquipment(): Record<EquipSlot, string | null> {
  return {
    weapon: null,
    shield: null,
    head: null,
    body: null,
    leftArm: null,
    rightArm: null,
    legs: null,
    accessory1: null,
    accessory2: null,
    accessory3: null,
  };
}

function defaultUnlockedSlots(): Record<EquipSlot, boolean> {
  return {
    weapon: true,
    shield: true,
    head: true,
    body: true,
    leftArm: true,
    rightArm: true,
    legs: true,
    accessory1: true,
    accessory2: false,
    accessory3: false,
  };
}

function emptyCounters(): PlayerCounters {
  return {
    ticks: 0,
    kills: 0,
    deaths: 0,
    damageDealt: 0,
    damageTaken: 0,
    hits: 0,
    misses: 0,
    dodges: 0,
    crits: 0,
    itemsUsed: 0,
    questsCompleted: 0,
    totalExpEarned: 0,
    totalSkillLevels: 0,
    killsByEnemy: {},
  };
}

export function createDefaultSettings(): GameSettings {
  return {
    ticksPerSecond: 1,
    timescaleMinutesPerTick: 1,
    weekdayFormat: "short",
    logLimit: 60,
    freezeLog: false,
    muteCombatLog: false,
    layoutPreset: "classic",
    pageBg: "dusty-slate",
    autosave: true,
    revealAllTabs: false,
  };
}

/**
 * Top-level headless game engine facade.
 *
 * UI and tests interact ONLY through this class and `events`.
 * Calling `tick()` advances one simulation step deterministically.
 */
export class GameEngine implements EngineContext {
  readonly events = new EventBus<GameEvents>();
  readonly rng: Rng;
  readonly timeSystem: TimeSystem;
  readonly statsSystem: StatsSystem;
  readonly skillSystem: SkillSystem;
  readonly effectSystem: EffectSystem;
  readonly inventorySystem: InventorySystem;
  readonly combatSystem: CombatSystem;
  readonly sceneQuestSystem: SceneQuestSystem;
  readonly trialSystem: TrialSystem;

  readonly player: PlayerState;
  readonly settings: GameSettings = createDefaultSettings();
  readonly logs: LogEntry[] = [];
  readonly unlockedActions = new Set<string>();
  activeActionId: string | null = null;
  activeDialogue: ActiveDialogue | null = null;
  activeTask: ActiveTask | null = null;

  private logSeq = 1;
  private tickRemainderMs = 0;

  constructor(
    readonly content: ContentPack,
    options: { seed?: number } = {},
  ) {
    this.rng = new Rng(options.seed);
    const rules = content.rules;

    this.timeSystem = new TimeSystem(
      content.weather,
      this.events,
      this.rng,
      rules.startMinutes,
      rules.startWeatherId,
    );
    this.statsSystem = new StatsSystem(rules, this.events, this.rng);
    this.skillSystem = new SkillSystem(content.skills, rules, this.events);
    this.effectSystem = new EffectSystem(content.effects);
    this.inventorySystem = new InventorySystem(content.items, this.events);
    this.combatSystem = new CombatSystem(
      content.areas,
      content.enemies,
      this.inventorySystem,
      rules,
      this.events,
      this.rng,
    );
    this.sceneQuestSystem = new SceneQuestSystem(
      content.scenes,
      content.quests,
      this.events,
      rules.startSceneId,
    );
    this.trialSystem = new TrialSystem(content.trials, this.events);

    this.player = this.createFreshPlayer();
    this.bindAllHooks();
    this.grantStartingBundle();
    this.recalcStats();
  }

  private createFreshPlayer(): PlayerState {
    const r = this.content.rules;
    const base = { ...r.startingStats };
    return {
      name: "You",
      titleId: r.startTitleId,
      unlockedTitleIds: [r.startTitleId],
      level: 1,
      exp: 0,
      expToNext: r.playerExpForNextLevel(1),
      hp: base.hpMax,
      energy: base.energyMax,
      boredom: 0,
      alive: true,
      wealth: 0,
      karma: 0,
      baseLuck: 1,
      baseCritChance: 0.008,
      base,
      growthPotential: { ...r.startingGrowthPotential },
      derived: {
        ...base,
        weaponStr: 0,
        weaponInt: 0,
        equipAgl: 0,
        critChance: 0.008,
        critPower: 1,
        dodgeChance: 0,
        energyDrainPerTick: r.baseEnergyDrainPerTick,
        efficiency: 1,
        expGainMult: 1,
        luck: 1,
        powerRank: 1,
        damageDealtMult: 1,
        damageTakenMult: 1,
        hitBonus: 0,
        unarmedPower: 0,
      },
      equipment: emptyEquipment(),
      unlockedSlots: { ...r.initialUnlockedSlots },
      revealedPanels: { ...r.initialRevealedPanels },
      completedTasks: {},
      seenDialogues: [],
      completedTrials: {},
      shopPurchased: {},
      shopDailyPurchased: {},
      flags: {},
      statsCounters: emptyCounters(),
    };
  }

  private bindAllHooks(): void {
    this.skillSystem.bindHooks(this);
    this.sceneQuestSystem.bindQuestHooks(this);
    this.events.on("areaCleared", ({ areaId }) => {
      const key = `__area:${areaId}`;
      this.player.completedTasks[key] = (this.player.completedTasks[key] ?? 0) + 1;
    });
    this.content.setup?.(this, this.events);
  }

  private grantStartingBundle(): void {
    for (const entry of this.content.startingItems ?? []) {
      this.inventorySystem.add(entry.itemId, entry.amount, this);
    }
    for (const actionId of this.content.startingActions ?? []) {
      if (this.content.actions.has(actionId)) {
        this.unlockedActions.add(actionId);
      }
    }
  }

  get time(): TimeState {
    return this.timeSystem.state;
  }

  get combat(): CombatState {
    return this.combatSystem.state;
  }

  get currentSceneId(): string {
    return this.sceneQuestSystem.currentSceneId;
  }

  get inventory(): readonly InventoryItemInstance[] {
    return this.inventorySystem.items;
  }

  get effects(): readonly ActiveEffect[] {
    return this.effectSystem.active;
  }

  /**
   * High-frequency simulation step (e.g. 100ms in browser) that smoothly advances
   * timed tasks while keeping full game ticks (combat/energy/skills) at 1/sec.
   */
  step(dtMs: number): void {
    if (dtMs <= 0) return;
    const taskResult = this.advanceTask(dtMs);
    this.tickRemainderMs += dtMs;
    let ticked = false;
    while (this.tickRemainderMs >= 1000) {
      this.tickRemainderMs -= 1000;
      this.runOneSecondTick(false);
      ticked = true;
    }
    if (!ticked) {
      if (taskResult === "completed") {
        this.events.emit("stateChanged", { reason: "taskLifecycle" });
      } else if (taskResult === "progress") {
        this.events.emit("stateChanged", { reason: "taskProgress" });
      }
    }
  }

  /** Advance simulation by one full 1-second game tick (deterministic for headless tests). */
  tick(): void {
    this.advanceTask(1000);
    this.runOneSecondTick(true);
  }

  private runOneSecondTick(fromDirectTick: boolean): void {
    void fromDirectTick;
    this.player.statsCounters.ticks += 1;
    if (this.content.rules.enableClock) {
      this.timeSystem.advance(this.settings.timescaleMinutesPerTick);
    }

    const scene = this.sceneQuestSystem.getCurrentScene();
    scene.onStayTick?.(this);

    // Active toggle action tick (deactivate if condition no longer holds).
    if (this.activeActionId) {
      const action = this.content.actions.get(this.activeActionId);
      if (!action || (action.condition && !action.condition(this))) {
        this.activeActionId = null;
        this.recalcStats();
      } else {
        action.onTick?.(this);
      }
    }

    // Status effect ticks.
    this.effectSystem.tick(this);

    // Continuous task tick (runs once per simulation tick while active).
    if (this.activeTask && this.activeTask.continuous && !this.activeTask.paused) {
      const taskChoice = scene.choices.find((c) => c.id === this.activeTask?.choiceId);
      if (
        this.activeTask.sceneId !== scene.id ||
        !taskChoice ||
        !this.isChoiceVisible(taskChoice) ||
        !this.evaluateChoiceEnabled(taskChoice).enabled
      ) {
        this.activeTask = null;
      } else {
        this.player.completedTasks[taskChoice.id] =
          (this.player.completedTasks[taskChoice.id] ?? 0) + 1;
        this.executeChoiceOutcome(taskChoice);
        this.events.emit("taskCompleted", { sceneId: scene.id, choiceId: taskChoice.id });
      }
    }

    // Combat round OR idle tick (actively running a timed or continuous task is not idle).
    const isDoingTask = this.activeTask !== null && !this.activeTask.paused;
    if (this.combatSystem.state.active) {
      this.combatSystem.stepRound(this.player, this);
    } else if (!isDoingTask) {
      this.events.emit("idleTick", { sceneId: scene.id });
    }

    // Energy drain (Proto23-style continuous sat/energy decay + empty-energy hook).
    if (this.player.energy > 0) {
      this.player.energy = Math.max(0, this.player.energy - this.player.derived.energyDrainPerTick);
    } else {
      this.events.emit("energyEmptyTick", { sceneId: scene.id });
    }

    // Keep efficiency & derived stats synchronized with current energy.
    this.recalcStats();

    this.events.emit("tick", {
      totalMinutes: this.time.totalMinutes,
      inCombat: this.combat.active,
      sceneId: scene.id,
    });
    this.events.emit("stateChanged", { reason: "tick" });
  }

  log(text: string, tone: LogTone = "info", isCombat = false): void {
    if (this.settings.freezeLog) return;
    if (isCombat && this.settings.muteCombatLog) return;

    const entry: LogEntry = {
      id: this.logSeq++,
      timestamp: formatCalendarTime(this.time),
      text,
      tone,
      isCombat,
    };
    this.logs.push(entry);
    while (this.logs.length > this.settings.logLimit) {
      this.logs.shift();
    }
    this.events.emit("log", entry);
  }

  clearLogs(keepLast = 0): void {
    if (keepLast <= 0) {
      this.logs.length = 0;
    } else if (this.logs.length > keepLast) {
      this.logs.splice(0, this.logs.length - keepLast);
    }
    this.events.emit("stateChanged", { reason: "clearLogs" });
  }

  recalcStats(): void {
    const mods: Modifier[] = [];

    // 1. Equipped title modifiers
    const title = this.content.titles.get(this.player.titleId);
    if (title?.modifiers) {
      for (const m of title.modifiers) mods.push({ ...m, source: `title:${title.id}` });
    }

    // 2. Skill level & milestone modifiers
    mods.push(...this.skillSystem.collectModifiers(this));

    // 3. Equipment modifiers
    mods.push(...this.inventorySystem.collectEquippedModifiers(this.player));

    // 4. Status effect modifiers
    mods.push(...this.effectSystem.collectModifiers());

    // 5. Active toggle action modifiers
    if (this.activeActionId) {
      const action = this.content.actions.get(this.activeActionId);
      if (action?.modifiers) {
        for (const m of action.modifiers) mods.push({ ...m, source: `action:${action.id}` });
      }
    }

    // 6. Completed Trial tier permanent modifiers (e.g. Foundation grades)
    mods.push(...this.trialSystem.collectModifiers(this.player.completedTrials));

    this.statsSystem.recalculate({
      player: this.player,
      modifiers: mods,
      getEquippedItem: (slot) => this.inventorySystem.getEquipped(this.player, slot),
    });
  }

  getSkill(skillId: string): SkillState | undefined {
    return this.skillSystem.getState(skillId);
  }

  getSkillLevel(skillId: string): number {
    return this.skillSystem.getLevel(skillId);
  }

  giveSkillXp(skillId: string, amount: number, applyMultiplier = true): void {
    const globalSkillMult = this.statsSystem.pipeline.apply("skillExpGain", 1);
    this.skillSystem.grantXp(skillId, amount, applyMultiplier, this, globalSkillMult);
  }

  unlockSkill(skillId: string, minLevel = 1): boolean {
    const ok = this.skillSystem.unlockAtLevel(skillId, minLevel, this);
    if (ok) this.events.emit("stateChanged", { reason: "skill" });
    return ok;
  }

  giveExp(amount: number, raw = false): void {
    this.statsSystem.grantExp(
      this.player,
      amount,
      raw,
      () => this.recalcStats(),
      (text, tone) => this.log(text, tone),
    );
    this.events.emit("stateChanged", { reason: "exp" });
  }

  giveWealth(amount: number): void {
    if (amount <= 0) return;
    this.player.wealth += Math.round(amount);
    this.events.emit("stateChanged", { reason: "wealth" });
  }

  spendWealth(amount: number): boolean {
    if (amount < 0 || this.player.wealth < amount) return false;
    this.player.wealth -= Math.round(amount);
    this.events.emit("stateChanged", { reason: "wealth" });
    return true;
  }

  giveItem(itemId: string, amount = 1): InventoryItemInstance | null {
    const res = this.inventorySystem.add(itemId, amount, this);
    if (res) this.events.emit("stateChanged", { reason: "inventory" });
    return res;
  }

  removeItem(uidOrItemId: string, amount = 1): boolean {
    const ok = this.inventorySystem.remove(uidOrItemId, amount, this.player, this);
    if (ok) {
      this.pauseTaskIfUnavailable();
      this.events.emit("stateChanged", { reason: "inventory" });
    }
    return ok;
  }

  isItemDiscardable(itemId: string): boolean {
    const def = this.content.items.get(itemId);
    if (!def) return false;
    if (def.discardable === false) return false;
    if (def.category === "key" && def.discardable !== true) return false;
    return true;
  }

  discardItem(uid: string, amount = 1): boolean {
    const inst = this.inventorySystem.getByUid(uid);
    if (!inst) return false;
    if (!this.isItemDiscardable(inst.itemId)) return false;
    const itemId = inst.itemId;
    const removedAmt = Math.min(amount, inst.amount);
    const ok = this.inventorySystem.remove(uid, amount, this.player, this);
    if (ok) {
      this.pauseTaskIfUnavailable();
      this.events.emit("itemDiscarded", { itemId, amount: removedAmt });
      this.events.emit("stateChanged", { reason: "inventory" });
    }
    return ok;
  }

  private findShopEntry(shopId: string, itemId: string) {
    for (const scene of this.content.scenes.all()) {
      if (scene.shop?.id === shopId) {
        return scene.shop.items.find((entry) => entry.itemId === itemId) ?? null;
      }
    }
    return null;
  }

  getShopStockRemaining(shopId: string, itemId: string): number | null {
    const entry = this.findShopEntry(shopId, itemId);
    if (!entry) return 0;
    if (entry.stock === undefined || entry.stock < 0) return null; // unlimited
    const key = `${shopId}:${itemId}`;
    if (entry.restock === "daily") {
      const today = Math.floor(Math.max(0, this.time.totalMinutes) / DAY_MINUTES);
      const rec = this.player.shopDailyPurchased[key];
      const boughtToday = rec && rec.day === today ? rec.count : 0;
      return Math.max(0, entry.stock - boughtToday);
    }
    const bought = this.player.shopPurchased[key] ?? 0;
    return Math.max(0, entry.stock - bought);
  }

  getShopItemPrice(basePrice: number): number {
    const discountMult = Math.max(0.25, this.statsSystem.pipeline.apply("shopDiscount", 1));
    return Math.max(1, Math.round(basePrice * discountMult));
  }

  buyShopItem(shopId: string, itemId: string, amount = 1): boolean {
    if (amount <= 0) return false;
    const entry = this.findShopEntry(shopId, itemId);
    if (!entry) return false;
    if (entry.showWhen && !evalReq(entry.showWhen, this)) return false;

    const remaining = this.getShopStockRemaining(shopId, itemId);
    if (remaining !== null && remaining < amount) return false;

    const unitPrice = this.getShopItemPrice(entry.price);
    const totalCost = unitPrice * amount;
    if (this.player.wealth < totalCost) return false;

    if (!this.spendWealth(totalCost)) return false;
    const key = `${shopId}:${itemId}`;
    if (entry.restock === "daily") {
      const today = Math.floor(Math.max(0, this.time.totalMinutes) / DAY_MINUTES);
      const rec = this.player.shopDailyPurchased[key];
      const boughtToday = rec && rec.day === today ? rec.count : 0;
      this.player.shopDailyPurchased[key] = { day: today, count: boughtToday + amount };
    } else {
      this.player.shopPurchased[key] = (this.player.shopPurchased[key] ?? 0) + amount;
    }
    this.giveItem(itemId, amount);
    const def = this.content.items.get(itemId);
    this.log(
      `Bought ${def?.name ?? itemId}${amount > 1 ? ` x${amount}` : ""} (${totalCost}c).`,
      "loot",
    );
    this.events.emit("stateChanged", { reason: "shop" });
    return true;
  }

  hasItem(itemId: string, amount = 1): boolean {
    return this.inventorySystem.countItem(itemId) >= amount;
  }

  useItem(uid: string): boolean {
    const ok = this.inventorySystem.use(uid, this.player, this);
    if (ok) this.events.emit("stateChanged", { reason: "itemUsed" });
    return ok;
  }

  equipItem(uid: string, preferredSlot?: EquipSlot): boolean {
    const ok = this.inventorySystem.equip(uid, this.player, this, preferredSlot);
    if (ok) this.events.emit("stateChanged", { reason: "equip" });
    return ok;
  }

  unequipSlot(slot: EquipSlot): boolean {
    const ok = this.inventorySystem.unequip(slot, this.player, this);
    if (ok) {
      this.pauseTaskIfUnavailable();
      this.events.emit("stateChanged", { reason: "unequip" });
    }
    return ok;
  }

  isItemEquipped(itemId: string): boolean {
    for (const slot of ALL_EQUIP_SLOTS) {
      const eq = this.inventorySystem.getEquipped(this.player, slot);
      if (eq && eq.def.id === itemId) return true;
    }
    return false;
  }

  applyEffect(effectId: string, durationTicks: number, magnitude = 1): void {
    this.effectSystem.apply(effectId, durationTicks, magnitude, this);
    this.events.emit("stateChanged", { reason: "effect" });
  }

  removeEffect(effectId: string): void {
    this.effectSystem.remove(effectId, this);
    this.events.emit("stateChanged", { reason: "effect" });
  }

  hasEffect(effectId: string): boolean {
    return this.effectSystem.has(effectId);
  }

  heal(amount: number): number {
    if (amount <= 0) return 0;
    const before = this.player.hp;
    this.player.hp = Math.min(this.player.derived.hpMax, this.player.hp + amount);
    this.events.emit("stateChanged", { reason: "heal" });
    return this.player.hp - before;
  }

  restoreEnergy(amount: number): number {
    if (amount <= 0) return 0;
    const before = this.player.energy;
    this.player.energy = Math.min(this.player.derived.energyMax, this.player.energy + amount);
    this.recalcStats();
    this.events.emit("stateChanged", { reason: "energy" });
    return this.player.energy - before;
  }

  grantTitle(titleId: string): boolean {
    const def = this.content.titles.get(titleId);
    if (!def) return false;
    if (this.player.unlockedTitleIds.includes(titleId)) return false;
    this.player.unlockedTitleIds.push(titleId);
    this.player.titleId = titleId;
    this.recalcStats();
    this.log(`New Title Earned: "${def.name}"`, "perk");
    this.events.emit("stateChanged", { reason: "title" });
    return true;
  }

  selectTitle(titleId: string): boolean {
    if (!this.player.unlockedTitleIds.includes(titleId)) return false;
    this.player.titleId = titleId;
    this.recalcStats();
    this.events.emit("stateChanged", { reason: "title" });
    return true;
  }

  setPlayerName(name: string): void {
    const cleaned = name.trim().slice(0, 24);
    if (cleaned.length > 0) {
      this.player.name = cleaned;
      this.events.emit("stateChanged", { reason: "name" });
    }
  }

  unlockAction(actionId: string): boolean {
    if (!this.content.actions.has(actionId)) return false;
    if (this.unlockedActions.has(actionId)) return false;
    this.unlockedActions.add(actionId);
    const def = this.content.actions.require(actionId);
    this.log(`Action Unlocked: ${def.name}`, "skill");
    this.events.emit("stateChanged", { reason: "action" });
    return true;
  }

  toggleAction(actionId: string): boolean {
    if (!this.unlockedActions.has(actionId)) return false;
    if (this.activeActionId === actionId) {
      this.activeActionId = null;
      this.recalcStats();
      this.events.emit("stateChanged", { reason: "action" });
      return true;
    }
    const def = this.content.actions.get(actionId);
    if (!def) return false;
    if (def.condition && !def.condition(this)) return false;
    this.activeActionId = actionId;
    this.recalcStats();
    this.events.emit("stateChanged", { reason: "action" });
    return true;
  }

  random(): number {
    return this.rng.next();
  }

  openDialogue(
    speaker: string,
    text: string,
    canEnd = true,
    narration?: string,
    options: {
      dialogueId?: string;
      appendIfSameSpeaker?: boolean;
      choices?: DialogueOption[];
      lines?: DialogueLine[];
    } = {},
  ): void {
    if (this.combat.active) {
      this.combatSystem.reset();
    }
    this.player.revealedPanels.encounter = true;

    if (options.dialogueId && !this.player.seenDialogues.includes(options.dialogueId)) {
      this.player.seenDialogues.push(options.dialogueId);
    }

    const newLines: DialogueLine[] = options.lines && options.lines.length > 0
      ? options.lines.map((l) => ({ ...l }))
      : [
        ...(text ? [{ text, kind: "speech" as const }] : []),
        ...(narration ? [{ text: narration, kind: "narration" as const }] : []),
      ];

    const shouldAppend =
      (options.appendIfSameSpeaker ?? true) &&
      this.activeDialogue !== null &&
      this.activeDialogue.speaker === speaker;

    if (shouldAppend && this.activeDialogue) {
      if (options.dialogueId) this.activeDialogue.dialogueId = options.dialogueId;
      this.activeDialogue.lines = [...this.activeDialogue.lines, ...newLines];
      this.activeDialogue.canEnd = canEnd;
      this.activeDialogue.choices = options.choices;
    } else {
      this.activeDialogue = {
        ...(options.dialogueId ? { dialogueId: options.dialogueId } : {}),
        speaker,
        lines: newLines,
        canEnd,
        ...(options.choices ? { choices: options.choices } : {}),
      };
    }

    const logText = newLines
      .map((l) => (l.kind === "speech" ? `"${l.text}"` : l.kind === "narration" ? `*${l.text}*` : l.text))
      .join(" ");
    this.log(`${speaker}: ${logText}`, "info");
    this.events.emit("stateChanged", { reason: "dialogue" });
  }

  private isDialogueOptionVisible(opt: DialogueChoiceDef): boolean {
    if (opt.showWhen && !evalReq(opt.showWhen, this)) return false;
    if (opt.hideWhen && evalReq(opt.hideWhen, this)) return false;
    if (opt.require && !evaluateRequirementSpecs(opt.require, this).passed) return false;
    return true;
  }

  openDialogueDef(dialogueId: string): boolean {
    const def = this.content.dialogues.get(dialogueId);
    if (!def) return false;

    let lines: DialogueLine[] = [];
    if (def.dynamicLines) {
      lines = def.dynamicLines(this);
    } else if (def.variants && def.variants.length > 0) {
      const matched = def.variants.find((v) => !v.when || evalReq(v.when, this));
      lines = matched ? matched.lines : [];
    } else if (def.lines) {
      lines = def.lines;
    }

    const visibleOpts = (def.options ?? []).filter((opt) => this.isDialogueOptionVisible(opt));
    const choices: DialogueOption[] = visibleOpts.map((opt) => ({
      id: opt.id,
      label: opt.label,
      ...(opt.tone ? { tone: opt.tone } : {}),
      action: () => {
        if (opt.effects && !this.executeEffects(opt.effects)) return;
        opt.action?.(this);
      },
    }));

    const speakerName = typeof def.speaker === "function" ? def.speaker(this) : def.speaker;
    this.openDialogue(speakerName, "", def.canEnd ?? true, undefined, {
      dialogueId: def.id,
      appendIfSameSpeaker: def.appendIfSameSpeaker ?? true,
      lines,
      ...(choices.length > 0 ? { choices } : {}),
    });
    return true;
  }

  executeEffects(effects: EffectBlock): boolean {
    // Atomic pre-checks for costs so partial effects never apply on insufficient funds/items.
    if (effects.spendWealth !== undefined && this.player.wealth < effects.spendWealth) {
      return false;
    }
    for (const spec of effects.removeItems ?? []) {
      if (!this.hasItem(spec.itemId, spec.amount ?? 1)) return false;
    }

    if (effects.spendWealth !== undefined && effects.spendWealth > 0) {
      this.spendWealth(effects.spendWealth);
    }
    for (const spec of effects.removeItems ?? []) {
      this.removeItem(spec.itemId, spec.amount ?? 1);
    }
    for (const spec of effects.giveItems ?? []) {
      this.giveItem(spec.itemId, spec.amount ?? 1);
    }
    if (effects.giveWealth !== undefined && effects.giveWealth > 0) {
      this.giveWealth(effects.giveWealth);
    }
    if (effects.unlockAction) {
      this.unlockAction(effects.unlockAction);
    }
    for (const sk of effects.unlockSkills ?? []) {
      this.unlockSkill(sk.skillId, sk.level ?? 1);
    }
    if (effects.completeQuest) {
      this.completeQuest(effects.completeQuest);
    }
    if (effects.startQuest) {
      if (typeof effects.startQuest === "string") {
        this.startQuest(effects.startQuest);
      } else {
        this.startQuest(effects.startQuest.questId, effects.startQuest.initialProgress);
      }
    }
    if (effects.moveToScene) {
      if (typeof effects.moveToScene === "string") {
        this.moveToScene(effects.moveToScene);
      } else {
        this.moveToScene(effects.moveToScene.sceneId, {
          keepDialogue: effects.moveToScene.keepDialogue,
        });
      }
    }
    if (effects.closeDialogue) {
      this.closeDialogue();
    }
    if (effects.openDialogue) {
      this.openDialogueDef(effects.openDialogue);
    }
    if (effects.enterArea) {
      this.enterArea(effects.enterArea);
    }
    if (effects.attemptTrial) {
      this.attemptTrial(effects.attemptTrial);
    }
    if (effects.log) {
      this.log(effects.log.text, effects.log.tone ?? "info");
    }
    return true;
  }

  private executeChoiceOutcome(choice: SceneChoice): void {
    if (choice.effects && !this.executeEffects(choice.effects)) return;
    choice.action?.(this);
  }

  /**
   * Computes an NPC quest status prefix (`[✓] `, `[!] `, `[?] `, or `""`) directly
   * from a DialogueDef's visible options and QuestDef.giver metadata.
   */
  getDialogueQuestBadge(dialogueId: string): string {
    const def = this.content.dialogues.get(dialogueId);
    if (!def) return "";
    const speakerName = typeof def.speaker === "function" ? def.speaker(this) : def.speaker;

    const visibleOpts = (def.options ?? []).filter((opt) => this.isDialogueOptionVisible(opt));
    for (const opt of visibleOpts) {
      const cq = opt.effects?.completeQuest;
      if (cq && this.getQuestState(cq)?.status === "ready") return "[✓] ";
    }
    for (const q of this.content.quests.all()) {
      if (q.giver === speakerName && this.getQuestState(q.id)?.status === "ready") return "[✓] ";
    }
    for (const opt of visibleOpts) {
      const sq = opt.effects?.startQuest;
      const sqId = typeof sq === "string" ? sq : sq?.questId;
      if (sqId && !opt.effects?.completeQuest && this.canStartQuest(sqId)) return "[!] ";
    }
    for (const q of this.content.quests.all()) {
      if (q.giver === speakerName && this.getQuestState(q.id)?.status === "active") return "[?] ";
    }
    return "";
  }

  getChoiceLabel(choice: SceneChoice): string {
    const base = typeof choice.label === "function" ? choice.label(this) : choice.label;
    if (choice.showQuestBadge && choice.effects?.openDialogue) {
      return `${this.getDialogueQuestBadge(choice.effects.openDialogue)}${base}`;
    }
    return base;
  }

  evaluateRequirement(r: Requirement): boolean {
    return evalReq(r, this);
  }

  evaluateTrial(trialId: string): TrialEvaluation | null {
    return this.trialSystem.evaluate(trialId, this);
  }

  attemptTrial(trialId: string): TrialCompletionRecord | null {
    const res = this.trialSystem.attempt(trialId, this);
    if (res) this.events.emit("stateChanged", { reason: "trial" });
    return res;
  }

  getRequirementNameResolver(): RequirementNameResolver {
    return {
      itemName: (id) => this.content.items.get(id)?.name ?? id,
      skillName: (id) => this.content.skills.get(id)?.name ?? id,
      questName: (id) => this.content.quests.get(id)?.name ?? id,
      enemyName: (id) => this.content.enemies.get(id)?.name ?? id,
      areaName: (id) => this.content.areas.get(id)?.name ?? id,
      trialName: (id) => this.content.trials.get(id)?.name ?? id,
    };
  }

  isChoiceVisible(choice: SceneChoice): boolean {
    if (choice.finite && (this.player.completedTasks[choice.id] ?? 0) >= 1) return false;
    if (choice.showWhen && !evalReq(choice.showWhen, this)) return false;
    if (choice.hideWhen && evalReq(choice.hideWhen, this)) return false;
    if (choice.visible && !choice.visible(this)) return false;
    return true;
  }

  evaluateChoiceEnabled(choice: SceneChoice): { enabled: boolean; reason: string | null } {
    const reqCheck = evaluateRequirementSpecs(choice.require, this);
    const customOk = choice.enabled ? choice.enabled(this) : true;
    const enabled = reqCheck.passed && customOk;
    if (enabled) return { enabled: true, reason: null };

    if (choice.disabledReason) {
      const r =
        typeof choice.disabledReason === "function"
          ? choice.disabledReason(this)
          : choice.disabledReason;
      return { enabled: false, reason: r };
    }
    if (reqCheck.unmet.length > 0) {
      const names = this.getRequirementNameResolver();
      const labels = reqCheck.unmet
        .map((spec) => formatRequirementSpec(spec, names))
        .filter((s): s is string => s !== null);
      return { enabled: false, reason: labels.length > 0 ? labels.join(", ") : null };
    }
    return { enabled: false, reason: null };
  }

  closeDialogue(): void {
    if (!this.activeDialogue) return;
    this.activeDialogue = null;
    this.events.emit("stateChanged", { reason: "dialogue" });
  }

  revealPanels(panels: Partial<RevealedPanels>): void {
    Object.assign(this.player.revealedPanels, panels);
    this.events.emit("stateChanged", { reason: "reveal" });
  }

  addBoredom(amount: number): number {
    if (amount <= 0) return 0;
    const before = this.player.boredom;
    this.player.boredom = Math.min(100, before + amount);
    this.events.emit("stateChanged", { reason: "boredom" });
    return this.player.boredom - before;
  }

  reduceBoredom(amount: number): number {
    if (amount <= 0) return 0;
    const before = this.player.boredom;
    this.player.boredom = Math.max(0, before - amount);
    this.events.emit("stateChanged", { reason: "boredom" });
    return before - this.player.boredom;
  }

  unlockEquipSlot(slot: EquipSlot): void {
    if (this.player.unlockedSlots[slot]) return;
    this.player.unlockedSlots[slot] = true;
    this.events.emit("stateChanged", { reason: "slot" });
  }

  triggerChoice(choiceId: string): boolean {
    const scene = this.sceneQuestSystem.getCurrentScene();
    const choice = scene.choices.find((c) => c.id === choiceId);
    if (!choice) return false;
    if (!this.isChoiceVisible(choice)) return false;

    const isSameTask =
      this.activeTask !== null &&
      this.activeTask.sceneId === scene.id &&
      this.activeTask.choiceId === choice.id;

    // Clicking the currently active task toggles stop (continuous) or pause/resume (timed).
    if (isSameTask && this.activeTask) {
      if (this.activeTask.continuous) {
        this.activeTask = null;
        this.events.emit("stateChanged", { reason: "taskLifecycle" });
        return true;
      }
      if (!this.activeTask.paused) {
        this.activeTask.paused = true;
        this.events.emit("stateChanged", { reason: "taskLifecycle" });
        return true;
      }
      if (!this.evaluateChoiceEnabled(choice).enabled) return false;
      this.activeTask.paused = false;
      this.events.emit("stateChanged", { reason: "taskLifecycle" });
      return true;
    }

    if (!this.evaluateChoiceEnabled(choice).enabled) return false;

    if (choice.continuous) {
      if (this.combat.active) {
        this.combatSystem.reset();
      }
      const label = typeof choice.label === "function" ? choice.label(this) : choice.label;
      this.activeTask = {
        sceneId: scene.id,
        choiceId: choice.id,
        label,
        durationMs: 0,
        elapsedMs: 0,
        repeatable: true,
        continuous: true,
        paused: false,
      };
      this.events.emit("stateChanged", { reason: "taskLifecycle" });
      return true;
    }

    const durMs = Math.round((choice.durationSec ?? 0) * 1000);
    if (durMs <= 0) {
      this.activeTask = null;
      this.player.completedTasks[choice.id] = (this.player.completedTasks[choice.id] ?? 0) + 1;
      this.executeChoiceOutcome(choice);
      this.events.emit("taskCompleted", { sceneId: scene.id, choiceId: choice.id });
      this.events.emit("stateChanged", { reason: "choice" });
      return true;
    }

    if (this.combat.active) {
      this.combatSystem.reset();
    }

    const label = this.getChoiceLabel(choice);
    this.activeTask = {
      sceneId: scene.id,
      choiceId: choice.id,
      label,
      durationMs: durMs,
      elapsedMs: 0,
      repeatable: Boolean(choice.repeatable),
      paused: false,
    };
    this.events.emit("stateChanged", { reason: "taskLifecycle" });
    return true;
  }

  cancelTask(): void {
    if (!this.activeTask) return;
    this.activeTask = null;
    this.events.emit("stateChanged", { reason: "taskLifecycle" });
  }

  private pauseTaskIfUnavailable(): void {
    const task = this.activeTask;
    if (!task || task.paused) return;
    const scene = this.sceneQuestSystem.getCurrentScene();
    const choice = scene.choices.find((c) => c.id === task.choiceId);
    if (!choice || !this.evaluateChoiceEnabled(choice).enabled) {
      if (task.continuous) {
        this.activeTask = null;
      } else {
        task.paused = true;
      }
    }
  }

  private advanceTask(dtMs: number): "none" | "progress" | "completed" {
    const task = this.activeTask;
    if (!task || task.paused || task.continuous) return "none";

    if (task.sceneId !== this.currentSceneId) {
      this.activeTask = null;
      return "completed";
    }

    const scene = this.sceneQuestSystem.getCurrentScene();
    const choice = scene.choices.find((c) => c.id === task.choiceId);
    if (!choice || !this.isChoiceVisible(choice)) {
      this.activeTask = null;
      return "completed";
    }
    if (!this.evaluateChoiceEnabled(choice).enabled) {
      task.paused = true;
      return "completed";
    }

    task.elapsedMs += dtMs;
    if (task.elapsedMs < task.durationMs) {
      return "progress";
    }

    // Task completed!
    const wasRepeatable = task.repeatable;
    if (!wasRepeatable) {
      this.activeTask = null;
    } else {
      task.elapsedMs = task.elapsedMs % task.durationMs;
    }

    this.player.completedTasks[choice.id] = (this.player.completedTasks[choice.id] ?? 0) + 1;
    this.executeChoiceOutcome(choice);
    this.events.emit("taskCompleted", { sceneId: task.sceneId, choiceId: task.choiceId });

    // If repeatable, verify it's still valid after its action ran.
    if (wasRepeatable && this.activeTask === task) {
      const stillHere = this.currentSceneId === task.sceneId;
      const stillVisible = this.isChoiceVisible(choice);
      const stillEnabled = this.evaluateChoiceEnabled(choice).enabled;
      if (!stillHere || !stillVisible) {
        this.activeTask = null;
      } else if (!stillEnabled) {
        task.paused = true;
      }
    }
    return "completed";
  }

  moveToScene(sceneId: string, options: { keepDialogue?: boolean } = {}): boolean {
    if (this.combat.active) {
      this.combatSystem.reset();
    }
    this.activeTask = null;
    if (!options.keepDialogue) {
      this.activeDialogue = null;
    }
    const ok = this.sceneQuestSystem.moveTo(sceneId, this);
    if (ok) this.events.emit("stateChanged", { reason: "scene" });
    return ok;
  }

  enterArea(areaId: string): boolean {
    this.activeTask = null;
    this.activeDialogue = null;
    this.player.revealedPanels.encounter = true;
    this.player.flags.combatStatsUnlocked = true;
    const ok = this.combatSystem.enterArea(areaId, this);
    if (ok) this.events.emit("stateChanged", { reason: "combat" });
    return ok;
  }

  retreatFromCombat(): void {
    this.combatSystem.retreat(this);
    this.events.emit("stateChanged", { reason: "combat" });
  }

  startQuest(questId: string, initialProgress?: Record<string, number>): boolean {
    const ok = this.sceneQuestSystem.startQuest(questId, this, initialProgress);
    if (ok) this.events.emit("stateChanged", { reason: "quest" });
    return ok;
  }

  completeQuest(questId: string): boolean {
    const ok = this.sceneQuestSystem.completeQuest(questId, this);
    if (ok) this.events.emit("stateChanged", { reason: "quest" });
    return ok;
  }

  isDailyQuestAvailable(questId: string): boolean {
    return this.sceneQuestSystem.isDailyAvailable(questId, this.time.totalMinutes);
  }

  canStartQuest(questId: string): boolean {
    return this.sceneQuestSystem.canStartQuest(questId, this.time.totalMinutes);
  }

  getQuestState(questId: string): QuestState | undefined {
    return this.sceneQuestSystem.getQuestState(questId);
  }

  setFlag(key: string, value: boolean | number | string): void {
    this.player.flags[key] = value;
    this.events.emit("stateChanged", { reason: "flag" });
  }

  getFlag(key: string, fallback: boolean): boolean;
  getFlag(key: string, fallback: number): number;
  getFlag(key: string, fallback: string): string;
  getFlag(
    key: string,
    fallback: boolean | number | string,
  ): boolean | number | string {
    const val = this.player.flags[key];
    return val !== undefined ? val : fallback;
  }

  exportSave(): SaveDataV1 {
    return {
      schemaVersion: 1,
      savedAt: new Date().toISOString(),
      player: {
        name: this.player.name,
        titleId: this.player.titleId,
        unlockedTitleIds: [...this.player.unlockedTitleIds],
        level: this.player.level,
        exp: this.player.exp,
        hp: this.player.hp,
        energy: this.player.energy,
        boredom: this.player.boredom,
        wealth: this.player.wealth,
        karma: this.player.karma,
        base: { ...this.player.base },
        growthPotential: { ...this.player.growthPotential },
        equipment: { ...this.player.equipment },
        unlockedSlots: { ...this.player.unlockedSlots },
        revealedPanels: { ...this.player.revealedPanels },
        completedTasks: { ...this.player.completedTasks },
        seenDialogues: [...this.player.seenDialogues],
        completedTrials: Object.fromEntries(
          Object.entries(this.player.completedTrials).map(([k, v]) => [
            k,
            { ...v, unlockedTierIds: [...v.unlockedTierIds] },
          ]),
        ),
        shopPurchased: { ...this.player.shopPurchased },
        shopDailyPurchased: Object.fromEntries(
          Object.entries(this.player.shopDailyPurchased).map(([k, v]) => [k, { ...v }]),
        ),
        flags: { ...this.player.flags },
        statsCounters: {
          ...this.player.statsCounters,
          killsByEnemy: { ...this.player.statsCounters.killsByEnemy },
        },
      },
      time: {
        totalMinutes: this.time.totalMinutes,
        weatherId: this.time.weatherId,
        weatherRemainingMinutes: this.time.weatherRemainingMinutes,
      },
      skills: this.skillSystem.exportSave(),
      inventory: this.inventorySystem.items.map((i) => ({ ...i })),
      effects: this.effectSystem.active.map((e) => ({ ...e })),
      quests: this.sceneQuestSystem.exportQuests(),
      currentSceneId: this.currentSceneId,
      activeDialogue: this.activeDialogue
        ? {
          ...(this.activeDialogue.dialogueId ? { dialogueId: this.activeDialogue.dialogueId } : {}),
          speaker: this.activeDialogue.speaker,
          canEnd: this.activeDialogue.canEnd,
          lines: this.activeDialogue.lines.map((l) => ({ ...l })),
        }
        : null,
      unlockedActions: [...this.unlockedActions],
      activeActionId: this.activeActionId,
      settings: { ...this.settings },
    };
  }

  loadSave(data: SaveDataV1): void {
    this.combatSystem.reset();
    this.activeTask = null;
    if (data.activeDialogue && Array.isArray(data.activeDialogue.lines)) {
      this.activeDialogue = {
        ...(data.activeDialogue.dialogueId ? { dialogueId: data.activeDialogue.dialogueId } : {}),
        speaker: data.activeDialogue.speaker,
        canEnd: data.activeDialogue.canEnd,
        lines: data.activeDialogue.lines.map((l) => ({ ...l })),
      };
    } else {
      this.activeDialogue = null;
    }

    Object.assign(this.player, {
      name: data.player.name || "You",
      titleId: this.content.titles.has(data.player.titleId)
        ? data.player.titleId
        : this.content.rules.startTitleId,
      unlockedTitleIds: data.player.unlockedTitleIds.filter((id) => this.content.titles.has(id)),
      level: Math.max(1, data.player.level),
      exp: Math.max(0, data.player.exp),
      hp: Math.max(1, data.player.hp),
      energy: Math.max(0, data.player.energy),
      boredom: Math.max(0, Math.min(100, data.player.boredom ?? 0)),
      wealth: Math.max(0, data.player.wealth),
      karma: data.player.karma ?? 0,
      alive: true,
      base: { ...data.player.base },
      growthPotential: { ...data.player.growthPotential },
      equipment: emptyEquipment(),
      unlockedSlots: { ...this.content.rules.initialUnlockedSlots, ...data.player.unlockedSlots },
      revealedPanels: data.player.revealedPanels
        ? { ...data.player.revealedPanels }
        : { encounter: true, player: true, inventory: true, log: true },
      completedTasks: { ...(data.player.completedTasks ?? {}) },
      seenDialogues: [...(data.player.seenDialogues ?? [])],
      completedTrials: Object.fromEntries(
        Object.entries(data.player.completedTrials ?? {}).map(([k, v]) => [
          k,
          { ...v, unlockedTierIds: [...(v.unlockedTierIds ?? [])] },
        ]),
      ),
      shopPurchased: { ...(data.player.shopPurchased ?? {}) },
      shopDailyPurchased: Object.fromEntries(
        Object.entries(data.player.shopDailyPurchased ?? {}).map(([k, v]) => [k, { ...v }]),
      ),
      flags: { ...data.player.flags },
      statsCounters: {
        ...emptyCounters(),
        ...data.player.statsCounters,
        killsByEnemy: { ...(data.player.statsCounters?.killsByEnemy ?? {}) },
      },
    });

    if (this.player.unlockedTitleIds.length === 0) {
      this.player.unlockedTitleIds.push(this.content.rules.startTitleId);
    }

    this.inventorySystem.load(data.inventory);
    // Re-link equipment only for items that still exist in inventory.
    for (const slot of ALL_EQUIP_SLOTS) {
      const uid = data.player.equipment[slot];
      this.player.equipment[slot] = uid && this.inventorySystem.getByUid(uid) ? uid : null;
    }

    this.timeSystem.load(
      data.time.totalMinutes,
      data.time.weatherId,
      data.time.weatherRemainingMinutes,
    );
    this.skillSystem.loadSaved(data.skills);
    this.effectSystem.load(data.effects);
    this.sceneQuestSystem.load(data.currentSceneId, data.quests);

    this.unlockedActions.clear();
    for (const id of data.unlockedActions ?? []) {
      if (this.content.actions.has(id)) this.unlockedActions.add(id);
    }
    this.activeActionId =
      data.activeActionId && this.unlockedActions.has(data.activeActionId)
        ? data.activeActionId
        : null;

    Object.assign(this.settings, createDefaultSettings(), data.settings);
    this.recalcStats();

    // Re-hydrate interactive DialogueDef choices after player/inventory/quests are restored
    // so refreshing mid-prompt (e.g. Mu's YES/NO defiance) never loses buttons or soft-locks.
    if (this.activeDialogue?.dialogueId) {
      const def = this.content.dialogues.get(this.activeDialogue.dialogueId);
      if (def?.options && def.options.length > 0) {
        const visibleOpts = def.options.filter((opt) => this.isDialogueOptionVisible(opt));
        if (visibleOpts.length > 0) {
          this.activeDialogue.choices = visibleOpts.map((opt) => ({
            id: opt.id,
            label: opt.label,
            ...(opt.tone ? { tone: opt.tone } : {}),
            action: () => {
              if (opt.effects && !this.executeEffects(opt.effects)) return;
              opt.action?.(this);
            },
          }));
        }
      }
    }

    this.events.emit("stateChanged", { reason: "load" });
  }

  hardReset(): void {
    this.combatSystem.reset();
    this.skillSystem.reset();
    this.effectSystem.reset();
    this.inventorySystem.reset();
    this.sceneQuestSystem.reset(this.content.rules.startSceneId);
    this.unlockedActions.clear();
    this.activeActionId = null;
    this.activeDialogue = null;
    this.activeTask = null;
    this.tickRemainderMs = 0;
    this.logs.length = 0;

    const fresh = this.createFreshPlayer();
    Object.assign(this.player, fresh);
    this.timeSystem.load(this.content.rules.startMinutes, this.content.rules.startWeatherId, 600);
    this.grantStartingBundle();
    this.recalcStats();
    this.events.emit("stateChanged", { reason: "reset" });
  }

  /**
   * Jump directly into the Chapter 1 sandbox state (all panels visible, standard
   * equipment slots unlocked, starter crackers, bedroom hub) for testing/recovery.
   */
  enterChapter1Sandbox(): void {
    this.hardReset();
    this.player.revealedPanels = {
      encounter: true,
      player: true,
      inventory: true,
      log: true,
    };
    this.player.unlockedSlots = defaultUnlockedSlots();
    this.player.flags.expUnlocked = true;
    this.player.flags.combatStatsUnlocked = true;
    this.giveItem("stale_cracker", 3);
    this.moveToScene("bedroom");
    this.recalcStats();
    this.events.emit("stateChanged", { reason: "chapter1" });
  }
}
