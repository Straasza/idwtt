import type { GameEngine } from "../../engine/engine.ts";
import { LUNAR_PHASES } from "../../engine/rules.ts";
import {
  clearLocalStorageSave,
  decodeSaveBase64,
  encodeSaveBase64,
  saveToLocalStorage,
} from "../../engine/save.ts";
import { formatCalendarTime, formatWeekday } from "../../engine/time.ts";
import type { WeekdayFormat } from "../../engine/types.ts";
import { escapeHtml, formatInt } from "../format.ts";
import type { TooltipController } from "../tooltip.ts";

export type CenterTab = "scene" | "skills" | "actions" | "quests" | "settings";

export class CenterPanel {
  private activeTab: CenterTab = "scene";
  private saveStatusMessage = "";

  constructor(
    private readonly root: HTMLElement,
    private readonly engine: GameEngine,
    private readonly tooltip: TooltipController,
    private readonly onSettingsUpdated: () => void,
  ) {}

  render(): void {
    this.root.innerHTML = "";
    this.root.appendChild(this.renderHeader());

    const content = document.createElement("div");
    content.className = "center-content";

    if (this.activeTab === "scene") this.renderSceneView(content);
    else if (this.activeTab === "skills") this.renderSkillsView(content);
    else if (this.activeTab === "actions") this.renderActionsView(content);
    else if (this.activeTab === "quests") this.renderQuestsView(content);
    else this.renderSettingsView(content);

    this.root.appendChild(content);
    this.root.appendChild(this.renderTabBar());
  }

  private renderHeader(): HTMLElement {
    const t = this.engine.time;
    const scene = this.engine.sceneQuestSystem.getCurrentScene();
    const weather = this.engine.timeSystem.getCurrentWeather();
    const moon = LUNAR_PHASES[t.lunarPhase] ?? LUNAR_PHASES[0]!;

    const header = document.createElement("div");
    header.className = "world-header";

    const loc = document.createElement("div");
    loc.innerHTML =
      `<div class="muted">Location</div>` +
      `<div class="world-location">${
        scene.isIndoors ? `|${escapeHtml(scene.locationName)}|` : escapeHtml(scene.locationName)
      }</div>`;

    const right = document.createElement("div");
    right.className = "world-clock-block";

    const weatherRow = document.createElement("div");
    weatherRow.className = "world-weather";
    const seasonLabel = t.season.charAt(0).toUpperCase() + t.season.slice(1);
    weatherRow.innerHTML =
      `<span class="season-tag season-${t.season}">${seasonLabel}</span>` +
      `<span style="color:${weather?.color ?? "#fff"}">${escapeHtml(weather?.name ?? t.weatherId)}</span>` +
      (weather?.badge ? `<span>${weather.badge}</span>` : "") +
      (!t.isDay ? `<span title="${escapeHtml(moon.name)}">${moon.symbol}</span>` : "");

    const timeRow = document.createElement("div");
    timeRow.className = "world-time";
    const wd = formatWeekday(t.dayOfWeek, this.engine.settings.weekdayFormat);
    timeRow.textContent = `${wd} ${formatCalendarTime(t)}`;
    timeRow.title = "Click to cycle weekday format (Short / Long / JP)";
    timeRow.addEventListener("click", () => {
      const order: WeekdayFormat[] = ["short", "long", "jp"];
      const idx = order.indexOf(this.engine.settings.weekdayFormat);
      this.engine.settings.weekdayFormat = order[(idx + 1) % order.length]!;
      this.render();
    });

    right.append(weatherRow, timeRow);
    header.append(loc, right);
    return header;
  }

  private renderSceneView(container: HTMLElement): void {
    const scene = this.engine.sceneQuestSystem.getCurrentScene();
    const desc = document.createElement("div");
    desc.className = "scene-desc";
    desc.textContent = typeof scene.description === "function"
      ? scene.description(this.engine)
      : scene.description;
    container.appendChild(desc);

    const list = document.createElement("div");
    list.className = "choice-list";

    for (const choice of scene.choices) {
      if (choice.visible && !choice.visible(this.engine)) continue;

      const enabled = choice.enabled ? choice.enabled(this.engine) : true;
      const btn = document.createElement("button");
      btn.className = `choice-btn ${choice.tone ? `tone-${choice.tone}` : ""}`;
      btn.disabled = !enabled;

      const labelText = typeof choice.label === "function"
        ? choice.label(this.engine)
        : choice.label;
      const disabledHint = !enabled && choice.disabledReason
        ? ` (${typeof choice.disabledReason === "function" ? choice.disabledReason(this.engine) : choice.disabledReason})`
        : "";
      btn.textContent = labelText + disabledHint;

      if (choice.description) {
        this.tooltip.attach(btn, () => ({
          title: labelText,
          body: choice.description!,
        }));
      }

      btn.addEventListener("click", () => choice.action(this.engine));
      list.appendChild(btn);
    }

    container.appendChild(list);
  }

  private renderSkillsView(container: HTMLElement): void {
    const hdr = document.createElement("div");
    hdr.className = "list-section-header";
    hdr.textContent = "Skills";
    container.appendChild(hdr);

    const unlocked = this.engine.skillSystem.getUnlockedStates();
    if (unlocked.length === 0) {
      const empty = document.createElement("div");
      empty.className = "scene-desc muted";
      empty.textContent = "No skills unlocked yet. Linger, fight, dodge, or snack to discover skills.";
      container.appendChild(empty);
      return;
    }

    for (const st of unlocked) {
      const def = this.engine.content.skills.get(st.id);
      if (!def) continue;

      const pct = st.xpToNext > 0 ? Math.max(0, Math.min(100, (st.currentXp / st.xpToNext) * 100)) : 0;
      const row = document.createElement("div");
      row.className = "card-row";
      row.innerHTML =
        `<div class="card-row-top">` +
        `<strong>${escapeHtml(def.fullName ?? def.name)}</strong>` +
        `<span>Lv.${st.level} <span class="muted">(${escapeHtml(def.category)})</span></span>` +
        `</div>` +
        `<div class="meter"><div class="meter-fill skill" style="width:${pct.toFixed(1)}%"></div>` +
        `<div class="meter-label">${formatInt(st.currentXp)} / ${formatInt(st.xpToNext)} XP</div></div>` +
        `<div class="muted" style="margin-top:4px">${escapeHtml(def.effectSummary(st.level))}</div>`;

      this.tooltip.attach(row, () => {
        const nextMs = def.milestones?.find((m) => !st.claimedMilestones.includes(m.level));
        const footer = nextMs
          ? `Next perk at Lv.${nextMs.level}: ${nextMs.description}`
          : "All perks unlocked";
        return {
          title: def.fullName ?? def.name,
          body: def.description,
          footer,
        };
      });
      container.appendChild(row);
    }
  }

  private renderActionsView(container: HTMLElement): void {
    const hdr = document.createElement("div");
    hdr.className = "list-section-header";
    hdr.textContent = "Toggle Actions";
    container.appendChild(hdr);

    const unlocked = [...this.engine.unlockedActions];
    if (unlocked.length === 0) {
      const empty = document.createElement("div");
      empty.className = "scene-desc muted";
      empty.textContent = "No actions unlocked yet.";
      container.appendChild(empty);
      return;
    }

    for (const id of unlocked) {
      const def = this.engine.content.actions.get(id);
      if (!def) continue;
      const isActive = this.engine.activeActionId === id;
      const canRun = !def.condition || def.condition(this.engine);

      const row = document.createElement("div");
      row.className = "card-row";
      row.style.cursor = canRun || isActive ? "pointer" : "not-allowed";
      row.innerHTML =
        `<div class="card-row-top">` +
        `<strong>${escapeHtml(def.name)}</strong>` +
        (isActive
          ? `<span class="badge badge-active">ACTIVE</span>`
          : `<span class="muted">${canRun ? "Click to activate" : "Unavailable"}</span>`) +
        `</div>` +
        `<div class="muted">${escapeHtml(def.description)}</div>`;
      row.addEventListener("click", () => this.engine.toggleAction(id));
      container.appendChild(row);
    }
  }

  private renderQuestsView(container: HTMLElement): void {
    const hdr = document.createElement("div");
    hdr.className = "list-section-header";
    hdr.textContent = "Journal & Quests";
    container.appendChild(hdr);

    const all = [...this.engine.sceneQuestSystem.quests.values()];
    if (all.length === 0) {
      const empty = document.createElement("div");
      empty.className = "scene-desc muted";
      empty.textContent = "No quests yet. Talk to Master Kael in the Courtyard.";
      container.appendChild(empty);
      return;
    }

    for (const st of all) {
      const def = this.engine.content.quests.get(st.id);
      if (!def) continue;
      const row = document.createElement("div");
      row.className = "card-row";

      const objHtml = def.objectives
        .map((o) => {
          const cur = st.progress[o.id] ?? 0;
          return `<div>• ${escapeHtml(o.description)}: ${cur}/${o.target}</div>`;
        })
        .join("");

      row.innerHTML =
        `<div class="card-row-top">` +
        `<strong>${escapeHtml(def.name)}</strong>` +
        `<span class="badge ${st.status === "completed" ? "badge-done" : "badge-active"}">${st.status.toUpperCase()}</span>` +
        `</div>` +
        `<div class="muted" style="margin-bottom:4px">${escapeHtml(def.description)}</div>` +
        objHtml +
        `<div class="muted" style="margin-top:4px">Reward: ${escapeHtml(def.rewardSummary)}</div>`;
      container.appendChild(row);
    }
  }

  private renderSettingsView(container: HTMLElement): void {
    const hdr = document.createElement("div");
    hdr.className = "list-section-header";
    hdr.textContent = "Settings & Saves";
    container.appendChild(hdr);

    // Layout preset selector
    const layoutRow = document.createElement("div");
    layoutRow.className = "setting-row";
    layoutRow.innerHTML = `<span>Panel Layout Preset</span>`;
    const layoutSel = document.createElement("select");
    layoutSel.className = "setting-select";
    layoutSel.innerHTML =
      `<option value="classic">Classic Proto23 (Stats Top-Left)</option>` +
      `<option value="stats-right">Stats Top-Right / Inv Bottom-Left</option>`;
    layoutSel.value = this.engine.settings.layoutPreset;
    layoutSel.addEventListener("change", () => {
      this.engine.settings.layoutPreset = layoutSel.value as "classic" | "stats-right";
      this.onSettingsUpdated();
    });
    layoutRow.appendChild(layoutSel);
    container.appendChild(layoutRow);

    // Tick speed selector
    const speedRow = document.createElement("div");
    speedRow.className = "setting-row";
    speedRow.innerHTML = `<span>Simulation Speed (ticks/sec)</span>`;
    const speedSel = document.createElement("select");
    speedSel.className = "setting-select";
    for (const rate of [1, 2, 4]) {
      const opt = document.createElement("option");
      opt.value = String(rate);
      opt.textContent = `${rate}× (${rate} tick/s)`;
      speedSel.appendChild(opt);
    }
    speedSel.value = String(this.engine.settings.ticksPerSecond);
    speedSel.addEventListener("change", () => {
      this.engine.settings.ticksPerSecond = Number(speedSel.value);
      this.onSettingsUpdated();
    });
    speedRow.appendChild(speedSel);
    container.appendChild(speedRow);

    // Save / Export / Import / Reset box
    const saveWrap = document.createElement("div");
    saveWrap.className = "card-row";

    const textarea = document.createElement("textarea");
    textarea.className = "save-box";
    textarea.placeholder = "Click Export to generate save string, or paste a save string here and click Import.";

    const btnRow = document.createElement("div");
    btnRow.className = "btn-row";
    btnRow.style.marginTop = "6px";

    const saveNowBtn = this.makeBtn("Save Now", () => {
      const ok = saveToLocalStorage(this.engine.exportSave());
      this.saveStatusMessage = ok ? "Saved to browser storage." : "Failed to save.";
      this.render();
    });

    const exportBtn = this.makeBtn("Export Text", () => {
      textarea.value = encodeSaveBase64(this.engine.exportSave());
      textarea.select();
      this.saveStatusMessage = "Save string generated above.";
      statusEl.textContent = this.saveStatusMessage;
    });

    const importBtn = this.makeBtn("Import Text", () => {
      try {
        const parsed = decodeSaveBase64(textarea.value);
        this.engine.loadSave(parsed);
        saveToLocalStorage(parsed);
        this.saveStatusMessage = "Save imported successfully!";
        this.onSettingsUpdated();
        this.render();
      } catch {
        this.saveStatusMessage = "Invalid save string.";
        statusEl.textContent = this.saveStatusMessage;
      }
    });

    const resetBtn = this.makeBtn("Hard Reset", () => {
      if (globalThis.confirm("Reset all progress and start a fresh run?")) {
        clearLocalStorageSave();
        this.engine.hardReset();
        this.saveStatusMessage = "Save wiped.";
        this.render();
      }
    });
    resetBtn.classList.add("danger");

    const statusEl = document.createElement("div");
    statusEl.className = "muted";
    statusEl.style.marginTop = "6px";
    statusEl.textContent = this.saveStatusMessage;

    btnRow.append(saveNowBtn, exportBtn, importBtn, resetBtn);
    saveWrap.append(textarea, btnRow, statusEl);
    container.appendChild(saveWrap);
  }

  private renderTabBar(): HTMLElement {
    const bar = document.createElement("div");
    bar.className = "tab-bar";

    const skillCount = this.engine.skillSystem.getUnlockedStates().length;
    const activeQuests = [...this.engine.sceneQuestSystem.quests.values()].filter(
      (q) => q.status === "active",
    ).length;

    const tabs: Array<[CenterTab, string]> = [
      ["scene", "World"],
      ["skills", `Skills (${skillCount})`],
      ["actions", "Actions"],
      ["quests", `Journal${activeQuests ? ` (${activeQuests})` : ""}`],
      ["settings", "Settings"],
    ];

    for (const [key, label] of tabs) {
      const btn = document.createElement("button");
      btn.className = `tab-btn ${this.activeTab === key ? "active" : ""}`;
      btn.textContent = label;
      btn.addEventListener("click", () => {
        this.activeTab = key;
        this.render();
      });
      bar.appendChild(btn);
    }
    return bar;
  }

  private makeBtn(label: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.className = "action-btn";
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }
}
