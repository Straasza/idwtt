import type { GameEngine } from "../engine/engine.ts";
import {
  clearLocalStorageSave,
  loadFromLocalStorage,
  saveToLocalStorage,
} from "../engine/save.ts";
import type { DevAppHost } from "./devBar.ts";
import { PAGE_BG_PRESETS } from "./format.ts";
import { CenterPanel } from "./panels/centerPanel.ts";
import { CombatPanel } from "./panels/combatPanel.ts";
import { InventoryPanel } from "./panels/inventoryPanel.ts";
import { LogPanel } from "./panels/logPanel.ts";
import { PlayerPanel } from "./panels/playerPanel.ts";
import { BackgroundTicker } from "./ticker.ts";
import { TooltipController } from "./tooltip.ts";

const APP_VERSION = "v0.2.0";
const STEP_MS = 100;

export interface GameAppOptions {
  /** Optional private dev/testing toolbar mounted only by `src/main.dev.ts`. */
  mountDevBar?: (slot: HTMLElement, host: DevAppHost) => () => void;
}

/**
 * Wires the headless GameEngine to the 5 DOM panels, pinned bottom utility strip,
 * background ticker, and autosave.
 */
export class GameApp {
  private readonly appRoot: HTMLElement;
  private readonly utilityBar: HTMLElement;
  private readonly playerEl: HTMLElement;
  private readonly combatEl: HTMLElement;
  private readonly inventoryEl: HTMLElement;
  private readonly centerEl: HTMLElement;
  private readonly logEl: HTMLElement;
  private readonly col1: HTMLElement;
  private readonly col2: HTMLElement;
  private readonly col3: HTMLElement;
  private activeLayoutPreset = "";
  private readonly tooltip: TooltipController;
  private readonly playerPanel: PlayerPanel;
  private readonly combatPanel: CombatPanel;
  private readonly inventoryPanel: InventoryPanel;
  private readonly centerPanel: CenterPanel;
  private readonly logPanel: LogPanel;
  private readonly ticker: BackgroundTicker;
  private stepsSinceSave = 0;
  private renderQueued = false;
  private onlyTaskDirty = false;
  private lastSavedLabel = "not saved";
  private lastUtilityKey = "";
  private readonly devSlot: HTMLElement | null = null;
  private readonly updateDevBar: (() => void) | null = null;

  constructor(private readonly engine: GameEngine, options: GameAppOptions = {}) {
    this.appRoot = requireElement("app");
    this.utilityBar = requireElement("utility-bar");
    this.playerEl = requireElement("panel-player");
    this.combatEl = requireElement("panel-combat");
    this.inventoryEl = requireElement("panel-inventory");
    this.centerEl = requireElement("panel-center");
    this.logEl = requireElement("panel-log");
    this.col1 = document.createElement("div");
    this.col2 = document.createElement("div");
    this.col3 = document.createElement("div");
    this.col1.className = "app-col";
    this.col2.className = "app-col";
    this.col3.className = "app-col";
    this.appRoot.append(this.col1, this.col2, this.col3);
    this.tooltip = new TooltipController(requireElement("tooltip"));

    this.playerPanel = new PlayerPanel(this.playerEl, engine, this.tooltip);
    this.combatPanel = new CombatPanel(this.combatEl, engine, this.tooltip);
    this.inventoryPanel = new InventoryPanel(this.inventoryEl, engine, this.tooltip);
    this.centerPanel = new CenterPanel(
      this.centerEl,
      engine,
      this.tooltip,
      () => this.applySettings(),
    );
    this.logPanel = new LogPanel(this.logEl, engine);

    if (options.mountDevBar) {
      this.devSlot = document.createElement("div");
      this.devSlot.className = "utility-group";
      this.updateDevBar = options.mountDevBar(this.devSlot, {
        engine: this.engine,
        refresh: () => this.renderAll(),
        setStatus: (label) => {
          this.lastSavedLabel = label;
          this.renderUtilityBar();
        },
        getSnapPreview: () => this.playerPanel.getSnapPreview(),
        setSnapPreview: (mode) => this.playerPanel.setSnapPreview(mode),
      });
    }

    this.ticker = new BackgroundTicker(() => {
      this.engine.step(STEP_MS * this.engine.settings.ticksPerSecond);
      if (this.engine.settings.autosave) {
        this.stepsSinceSave += 1;
        if (this.stepsSinceSave >= 150) {
          this.stepsSinceSave = 0;
          if (saveToLocalStorage(this.engine.exportSave())) {
            this.lastSavedLabel = `saved ${shortWallTime()}`;
            this.renderUtilityBar();
          }
        }
      }
    });
  }

  start(): void {
    document.title = this.engine.content.gameTitle;

    const existing = loadFromLocalStorage();
    if (existing) {
      this.engine.loadSave(existing);
      this.lastSavedLabel = "loaded";
      this.engine.log("Save loaded.", "system");
    }

    this.engine.events.on("stateChanged", ({ reason }) =>
      this.scheduleRender(reason === "taskProgress")
    );
    this.engine.events.on("log", () => this.logPanel.render());

    const flushAutosave = () => {
      if (this.engine.settings.autosave) {
        saveToLocalStorage(this.engine.exportSave());
      }
    };
    globalThis.addEventListener("beforeunload", flushAutosave);
    globalThis.addEventListener("pagehide", flushAutosave);

    this.applySettings();
    this.renderAll();
  }

  private applySettings(): void {
    const preset = this.engine.settings.layoutPreset;
    this.appRoot.classList.remove("layout-classic", "layout-stats-right");
    this.appRoot.classList.add(`layout-${preset}`);
    if (preset !== this.activeLayoutPreset) {
      this.activeLayoutPreset = preset;
      if (preset === "stats-right") {
        this.col1.append(this.combatEl, this.inventoryEl);
        this.col2.append(this.centerEl);
        this.col3.append(this.playerEl, this.logEl);
      } else {
        this.col1.append(this.playerEl, this.inventoryEl);
        this.col2.append(this.combatEl, this.centerEl);
        this.col3.append(this.logEl);
      }
    }
    const bgPreset =
      PAGE_BG_PRESETS.find((p) => p.id === this.engine.settings.pageBg) ?? PAGE_BG_PRESETS[0]!;
    document.documentElement.style.setProperty("--page-bg", bgPreset.hex);
    // Fixed 10Hz worker step; ticksPerSecond scales simulated dtMs cleanly.
    this.ticker.start(10);
    this.scheduleRender(false);
  }

  private scheduleRender(taskOnly: boolean): void {
    if (!this.renderQueued) {
      this.onlyTaskDirty = taskOnly;
    } else if (!taskOnly) {
      this.onlyTaskDirty = false;
    }
    if (this.renderQueued) return;
    this.renderQueued = true;
    queueMicrotask(() => {
      this.renderQueued = false;
      if (this.onlyTaskDirty) {
        this.centerPanel.updateTaskProgress();
      } else {
        this.renderAll();
      }
    });
  }

  private syncPanelVisibility(): void {
    const rev = this.engine.player.revealedPanels;
    this.combatEl.classList.toggle("panel-hidden", !rev.encounter);
    this.playerEl.classList.toggle("panel-hidden", !rev.player);
    this.inventoryEl.classList.toggle("panel-hidden", !rev.inventory);
    this.logEl.classList.toggle("panel-hidden", !rev.log);
  }

  private renderAll(): void {
    this.syncPanelVisibility();
    this.playerPanel.render();
    this.combatPanel.render();
    this.inventoryPanel.render();
    this.centerPanel.render();
    this.logPanel.render();
    this.renderUtilityBar();
    this.updateDevBar?.();
  }

  private renderUtilityBar(): void {
    const key = `${this.lastSavedLabel}|${this.engine.settings.autosave}`;
    if (key === this.lastUtilityKey) return;
    this.lastUtilityKey = key;

    this.utilityBar.innerHTML = "";

    const left = document.createElement("div");
    left.className = "utility-group";

    const saveBtn = document.createElement("button");
    saveBtn.className = "util-btn";
    saveBtn.textContent = "save";
    saveBtn.addEventListener("click", () => {
      if (saveToLocalStorage(this.engine.exportSave())) {
        this.lastSavedLabel = `saved ${shortWallTime()}`;
        this.renderUtilityBar();
      }
    });

    const loadBtn = document.createElement("button");
    loadBtn.className = "util-btn";
    loadBtn.textContent = "load";
    loadBtn.addEventListener("click", () => {
      const saved = loadFromLocalStorage();
      if (saved) {
        this.engine.loadSave(saved);
        this.lastSavedLabel = "loaded";
        this.applySettings();
      } else {
        this.lastSavedLabel = "no save";
        this.renderUtilityBar();
      }
    });

    const status = document.createElement("span");
    status.className = "util-status";
    status.textContent = this.lastSavedLabel;

    left.append(saveBtn, loadBtn, status);

    const right = document.createElement("div");
    right.className = "utility-group";

    const autoLabel = document.createElement("label");
    autoLabel.className = "util-check";
    const autoChk = document.createElement("input");
    autoChk.type = "checkbox";
    autoChk.checked = this.engine.settings.autosave;
    autoChk.addEventListener("change", () => {
      this.engine.settings.autosave = autoChk.checked;
    });
    autoLabel.append("Autosave", autoChk);

    const ver = document.createElement("span");
    ver.className = "util-status";
    ver.textContent = APP_VERSION;

    const delBtn = document.createElement("button");
    delBtn.className = "util-btn danger";
    delBtn.textContent = "delete save";
    delBtn.addEventListener("click", () => {
      if (globalThis.confirm("Delete save and restart?")) {
        clearLocalStorageSave();
        this.engine.hardReset();
        this.lastSavedLabel = "deleted";
        this.renderUtilityBar();
      }
    });

    right.append(autoLabel, ver, delBtn);
    if (this.devSlot) {
      this.utilityBar.append(left, this.devSlot, right);
      this.updateDevBar?.();
    } else {
      this.utilityBar.append(left, right);
    }
  }
}

function shortWallTime(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function requireElement(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required DOM element #${id}`);
  return el;
}
