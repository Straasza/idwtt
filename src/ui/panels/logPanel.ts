import type { GameEngine } from "../../engine/engine.ts";
import { escapeHtml } from "../format.ts";

export class LogPanel {
  private listEl!: HTMLElement;
  private controlsEl!: HTMLElement;
  private renderedLastId = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly engine: GameEngine,
    private readonly onThemeChanged: () => void,
  ) {
    this.mount();
  }

  private mount(): void {
    this.root.innerHTML = "";

    const header = document.createElement("div");
    header.className = "log-header";
    header.textContent = "m e s s a g e   l o g";

    this.listEl = document.createElement("div");
    this.listEl.className = "log-list";

    this.controlsEl = document.createElement("div");
    this.controlsEl.className = "log-controls";

    this.root.append(header, this.listEl, this.controlsEl);
    this.applyThemeClass();
    this.renderControls();
    this.renderLogs(true);
  }

  applyThemeClass(): void {
    this.root.classList.remove("log-theme-parchment", "log-theme-ink");
    this.root.classList.add(`log-theme-${this.engine.settings.logTheme}`);
  }

  render(): void {
    this.applyThemeClass();
    const logs = this.engine.logs;
    const latestId = logs.length > 0 ? logs[logs.length - 1]!.id : 0;
    if (latestId !== this.renderedLastId || (logs.length === 0 && this.listEl.childElementCount > 0)) {
      this.renderLogs(false);
    }
    this.renderControls();
  }

  private renderLogs(force: boolean): void {
    const logs = this.engine.logs;
    if (!force && logs.length === 0 && this.listEl.childElementCount === 0) return;

    this.listEl.innerHTML = "";
    for (let i = logs.length - 1; i >= 0; i--) {
      const entry = logs[i]!;
      const row = document.createElement("div");
      row.className = `log-entry tone-${entry.tone}`;
      row.title = entry.timestamp;
      row.innerHTML = escapeHtml(entry.text);
      this.listEl.appendChild(row);
    }
    this.renderedLastId = logs.length > 0 ? logs[logs.length - 1]!.id : 0;
  }

  private renderControls(): void {
    const s = this.engine.settings;
    this.controlsEl.innerHTML = "";

    const freezeBtn = document.createElement("button");
    freezeBtn.className = `log-ctrl-btn ${s.freezeLog ? "active" : ""}`;
    freezeBtn.textContent = s.freezeLog ? "freeze [X]" : "freeze";
    freezeBtn.addEventListener("click", () => {
      s.freezeLog = !s.freezeLog;
      this.renderControls();
    });

    const muteBtn = document.createElement("button");
    muteBtn.className = `log-ctrl-btn ${s.muteCombatLog ? "active" : ""}`;
    muteBtn.textContent = s.muteCombatLog ? "combat [X]" : "combat";
    muteBtn.addEventListener("click", () => {
      s.muteCombatLog = !s.muteCombatLog;
      this.renderControls();
    });

    // Live mockup toggle: Parchment Chronicle vs Deep Ink Scroll
    const themeBtn = document.createElement("button");
    themeBtn.className = "log-ctrl-btn";
    themeBtn.textContent = s.logTheme === "parchment" ? "log:paper" : "log:ink";
    themeBtn.title = "Toggle Parchment vs Deep Ink message log mockup";
    themeBtn.addEventListener("click", () => {
      s.logTheme = s.logTheme === "parchment" ? "ink" : "parchment";
      this.applyThemeClass();
      this.renderControls();
      this.onThemeChanged();
    });

    const clearBtn = document.createElement("button");
    clearBtn.className = "log-ctrl-btn";
    clearBtn.textContent = "CLR";
    clearBtn.addEventListener("click", () => {
      this.engine.clearLogs();
      this.renderLogs(true);
    });

    this.controlsEl.append(freezeBtn, muteBtn, themeBtn, clearBtn);
  }
}
