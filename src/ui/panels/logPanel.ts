import type { GameEngine } from "../../engine/engine.ts";
import { escapeHtml } from "../format.ts";

export class LogPanel {
  private listEl!: HTMLElement;
  private controlsEl!: HTMLElement;
  private renderedLastId = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly engine: GameEngine,
  ) {
    this.mount();
  }

  private mount(): void {
    this.root.innerHTML = "";

    const header = document.createElement("div");
    header.className = "log-header";
    header.textContent = "MESSAGE LOG";

    this.listEl = document.createElement("div");
    this.listEl.className = "log-list";

    this.controlsEl = document.createElement("div");
    this.controlsEl.className = "log-controls";

    this.root.append(header, this.listEl, this.controlsEl);
    this.renderControls();
    this.renderLogs(true);
  }

  render(): void {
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
    // Newest on top (matching Proto23's message log direction)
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
    freezeBtn.textContent = s.freezeLog ? "Freeze [X]" : "Freeze";
    freezeBtn.addEventListener("click", () => {
      s.freezeLog = !s.freezeLog;
      this.renderControls();
    });

    const muteBtn = document.createElement("button");
    muteBtn.className = `log-ctrl-btn ${s.muteCombatLog ? "active" : ""}`;
    muteBtn.textContent = s.muteCombatLog ? "Combat [OFF]" : "Combat [ON]";
    muteBtn.addEventListener("click", () => {
      s.muteCombatLog = !s.muteCombatLog;
      this.renderControls();
    });

    const clearBtn = document.createElement("button");
    clearBtn.className = "log-ctrl-btn";
    clearBtn.textContent = "CLR";
    clearBtn.addEventListener("click", () => {
      this.engine.clearLogs();
      this.renderLogs(true);
    });

    this.controlsEl.append(freezeBtn, muteBtn, clearBtn);
  }
}
