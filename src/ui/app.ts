import type { GameEngine } from "../engine/engine.ts";
import {
  clearLocalStorageSave,
  loadFromLocalStorage,
  saveToLocalStorage,
} from "../engine/save.ts";
import { CenterPanel } from "./panels/centerPanel.ts";
import { CombatPanel } from "./panels/combatPanel.ts";
import { InventoryPanel } from "./panels/inventoryPanel.ts";
import { LogPanel } from "./panels/logPanel.ts";
import { PlayerPanel } from "./panels/playerPanel.ts";
import { BackgroundTicker } from "./ticker.ts";
import { TooltipController } from "./tooltip.ts";

const APP_VERSION = "v0.1";

/**
 * Wires the headless GameEngine to the 5 DOM panels, pinned bottom utility strip,
 * background ticker, and autosave.
 */
export class GameApp {
  private readonly appRoot: HTMLElement;
  private readonly utilityBar: HTMLElement;
  private readonly tooltip: TooltipController;
  private readonly playerPanel: PlayerPanel;
  private readonly combatPanel: CombatPanel;
  private readonly inventoryPanel: InventoryPanel;
  private readonly centerPanel: CenterPanel;
  private readonly logPanel: LogPanel;
  private readonly ticker: BackgroundTicker;
  private tickCountSinceSave = 0;
  private renderQueued = false;
  private lastSavedLabel = "not saved";

  constructor(private readonly engine: GameEngine) {
    this.appRoot = requireElement("app");
    this.utilityBar = requireElement("utility-bar");
    this.tooltip = new TooltipController(requireElement("tooltip"));

    this.playerPanel = new PlayerPanel(requireElement("panel-player"), engine, this.tooltip);
    this.combatPanel = new CombatPanel(requireElement("panel-combat"), engine, this.tooltip);
    this.inventoryPanel = new InventoryPanel(requireElement("panel-inventory"), engine, this.tooltip);
    this.centerPanel = new CenterPanel(
      requireElement("panel-center"),
      engine,
      this.tooltip,
      () => this.applySettings(),
    );
    this.logPanel = new LogPanel(
      requireElement("panel-log"),
      engine,
      () => this.centerPanel.render(),
    );

    this.ticker = new BackgroundTicker(() => {
      this.engine.tick();
      if (this.engine.settings.autosave) {
        this.tickCountSinceSave += 1;
        if (this.tickCountSinceSave >= 15) {
          this.tickCountSinceSave = 0;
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

    this.engine.events.on("stateChanged", () => this.scheduleRender());
    this.engine.events.on("log", () => this.logPanel.render());

    globalThis.addEventListener("beforeunload", () => {
      if (this.engine.settings.autosave) {
        saveToLocalStorage(this.engine.exportSave());
      }
    });

    this.applySettings();
    this.renderAll();
  }

  private applySettings(): void {
    this.appRoot.classList.remove("layout-classic", "layout-stats-right");
    this.appRoot.classList.add(`layout-${this.engine.settings.layoutPreset}`);
    this.logPanel.applyThemeClass();
    this.ticker.start(this.engine.settings.ticksPerSecond);
    this.scheduleRender();
  }

  private scheduleRender(): void {
    if (this.renderQueued) return;
    this.renderQueued = true;
    queueMicrotask(() => {
      this.renderQueued = false;
      this.renderAll();
    });
  }

  private renderAll(): void {
    this.playerPanel.render();
    this.combatPanel.render();
    this.inventoryPanel.render();
    this.centerPanel.render();
    this.logPanel.render();
    this.renderUtilityBar();
  }

  private renderUtilityBar(): void {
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
    this.utilityBar.append(left, right);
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
