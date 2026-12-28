import type { GameEngine } from "../engine/engine.ts";
import { loadFromLocalStorage, saveToLocalStorage } from "../engine/save.ts";
import { CenterPanel } from "./panels/centerPanel.ts";
import { CombatPanel } from "./panels/combatPanel.ts";
import { InventoryPanel } from "./panels/inventoryPanel.ts";
import { LogPanel } from "./panels/logPanel.ts";
import { PlayerPanel } from "./panels/playerPanel.ts";
import { BackgroundTicker } from "./ticker.ts";
import { TooltipController } from "./tooltip.ts";

/**
 * Wires the headless GameEngine to the 5 DOM panels, background ticker, and autosave.
 */
export class GameApp {
  private readonly appRoot: HTMLElement;
  private readonly tooltip: TooltipController;
  private readonly playerPanel: PlayerPanel;
  private readonly combatPanel: CombatPanel;
  private readonly inventoryPanel: InventoryPanel;
  private readonly centerPanel: CenterPanel;
  private readonly logPanel: LogPanel;
  private readonly ticker: BackgroundTicker;
  private tickCountSinceSave = 0;
  private renderQueued = false;

  constructor(private readonly engine: GameEngine) {
    this.appRoot = requireElement("app");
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
    this.logPanel = new LogPanel(requireElement("panel-log"), engine);

    this.ticker = new BackgroundTicker(() => {
      this.engine.tick();
      this.tickCountSinceSave += 1;
      if (this.tickCountSinceSave >= 15) {
        this.tickCountSinceSave = 0;
        saveToLocalStorage(this.engine.exportSave());
      }
    });
  }

  start(): void {
    document.title = this.engine.content.gameTitle;

    const existing = loadFromLocalStorage();
    if (existing) {
      this.engine.loadSave(existing);
      this.engine.log("Loaded saved game.", "system");
    } else {
      this.engine.log(`Welcome to ${this.engine.content.gameTitle}`, "system");
      this.engine.log(
        "Tip: Rummage under the bed for starter gear, or sneak to the Courtyard to talk to Master Kael.",
        "info",
      );
    }

    this.engine.events.on("stateChanged", () => this.scheduleRender());
    this.engine.events.on("log", () => this.logPanel.render());

    globalThis.addEventListener("beforeunload", () => {
      saveToLocalStorage(this.engine.exportSave());
    });

    this.applySettings();
    this.renderAll();
  }

  private applySettings(): void {
    this.appRoot.classList.remove("layout-classic", "layout-stats-right");
    this.appRoot.classList.add(`layout-${this.engine.settings.layoutPreset}`);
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
  }
}

function requireElement(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required DOM element #${id}`);
  return el;
}
