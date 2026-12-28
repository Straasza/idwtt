import type { GameEngine } from "../../engine/engine.ts";
import { LUNAR_PHASES } from "../../engine/rules.ts";
import { decodeSaveBase64, encodeSaveBase64, saveToLocalStorage } from "../../engine/save.ts";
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
      `<div style="font-size:0.8em;color:#d7c8b0">Location:</div>` +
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
      `<span style="color:${weather?.color ?? "#f5ebd7"}">${escapeHtml(weather?.name ?? t.weatherId)}</span>` +
      (!t.isDay ? `<span title="${escapeHtml(moon.name)}" style="color:#f5e493">${moon.symbol}</span>` : "");

    const timeRow = document.createElement("div");
    timeRow.className = "world-time";
    const wd = formatWeekday(t.dayOfWeek, this.engine.settings.weekdayFormat);
    timeRow.textContent = `${wd} ${formatCalendarTime(t)}`;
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

  /** Ultra-dense 1-line 3-column Proto23-style skill table strips. */
  private renderSkillsView(container: HTMLElement): void {
    const hdr = document.createElement("div");
    hdr.className = "section-bar";
    hdr.textContent = "s k i l l s";
    container.appendChild(hdr);

    const unlocked = this.engine.skillSystem.getUnlockedStates();
    if (unlocked.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-note";
      empty.textContent = "Nothing here yet";
      container.appendChild(empty);
      return;
    }

    for (const st of unlocked) {
      const def = this.engine.content.skills.get(st.id);
      if (!def) continue;

      const pct = st.xpToNext > 0 ? Math.max(0, Math.min(100, (st.currentXp / st.xpToNext) * 100)) : 0;
      const row = document.createElement("div");
      row.className = "skill-row";
      row.innerHTML =
        `<div class="skill-col-name">${escapeHtml(def.name)} lvl: ${st.level}</div>` +
        `<div class="skill-col-xp">exp: ${formatInt(st.currentXp)}/${formatInt(st.xpToNext)}</div>` +
        `<div class="skill-col-bar"><div class="skill-bar-track">` +
        `<div class="skill-bar-fill" style="width:${pct.toFixed(1)}%"></div></div></div>`;

      this.tooltip.attach(row, () => {
        const nextMs = def.milestones?.find((m) => !st.claimedMilestones.includes(m.level));
        const parts = [def.effectSummary(st.level)];
        if (nextMs) parts.push(`Next perk (lvl ${nextMs.level}): ${nextMs.description}`);
        return {
          title: `${def.fullName ?? def.name} (lvl ${st.level})`,
          body: def.description,
          footer: parts.join(" | "),
        };
      });
      container.appendChild(row);
    }
  }

  private renderActionsView(container: HTMLElement): void {
    const hdr = document.createElement("div");
    hdr.className = "section-bar";
    hdr.textContent = "a c t i o n   l i s t";
    container.appendChild(hdr);

    const unlocked = [...this.engine.unlockedActions];
    if (unlocked.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-note";
      empty.textContent = "Nothing here yet";
      container.appendChild(empty);
      return;
    }

    for (const id of unlocked) {
      const def = this.engine.content.actions.get(id);
      if (!def) continue;
      const isActive = this.engine.activeActionId === id;
      const canRun = !def.condition || def.condition(this.engine);

      const row = document.createElement("div");
      row.className = `dense-row ${canRun || isActive ? "clickable" : ""} ${isActive ? "is-active" : ""}`;
      row.innerHTML =
        `<span>${escapeHtml(def.name)}</span>` +
        `<span>${isActive ? "[ON]" : canRun ? "[OFF]" : "[--]"}</span>`;
      this.tooltip.attach(row, () => ({
        title: def.name,
        body: def.description,
      }));
      row.addEventListener("click", () => this.engine.toggleAction(id));
      container.appendChild(row);
    }
  }

  private renderQuestsView(container: HTMLElement): void {
    const hdr = document.createElement("div");
    hdr.className = "section-bar";
    hdr.textContent = "j o u r n a l";
    container.appendChild(hdr);

    const all = [...this.engine.sceneQuestSystem.quests.values()];
    if (all.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-note";
      empty.textContent = "Nothing here yet";
      container.appendChild(empty);
      return;
    }

    for (const st of all) {
      const def = this.engine.content.quests.get(st.id);
      if (!def) continue;
      const block = document.createElement("div");
      block.className = "quest-block";

      const objHtml = def.objectives
        .map((o) => {
          const cur = st.progress[o.id] ?? 0;
          return `<div>- ${escapeHtml(o.description)}: ${cur}/${o.target}</div>`;
        })
        .join("");

      block.innerHTML =
        `<div class="quest-head">` +
        `<span>${escapeHtml(def.name)}</span>` +
        `<span class="${st.status === "completed" ? "quest-status-done" : "quest-status-active"}">[${st.status}]</span>` +
        `</div>` +
        `<div class="muted">${escapeHtml(def.description)}</div>` +
        objHtml +
        `<div class="muted">Reward: ${escapeHtml(def.rewardSummary)}</div>`;
      container.appendChild(block);
    }
  }

  private renderSettingsView(container: HTMLElement): void {
    const hdr = document.createElement("div");
    hdr.className = "section-bar";
    hdr.textContent = "s e t t i n g s";
    container.appendChild(hdr);

    // Layout preset
    const layoutRow = document.createElement("div");
    layoutRow.className = "setting-row";
    layoutRow.innerHTML = `<span>Panel layout</span>`;
    const layoutSel = document.createElement("select");
    layoutSel.className = "setting-select";
    layoutSel.innerHTML =
      `<option value="classic">Classic (Stats Top-Left)</option>` +
      `<option value="stats-right">Stats Top-Right</option>`;
    layoutSel.value = this.engine.settings.layoutPreset;
    layoutSel.addEventListener("change", () => {
      this.engine.settings.layoutPreset = layoutSel.value as "classic" | "stats-right";
      this.onSettingsUpdated();
    });
    layoutRow.appendChild(layoutSel);
    container.appendChild(layoutRow);

    // Message log surface toggle (Parchment vs Deep Ink mockup comparison)
    const logRow = document.createElement("div");
    logRow.className = "setting-row";
    logRow.innerHTML = `<span>Message log surface</span>`;
    const logSel = document.createElement("select");
    logSel.className = "setting-select";
    logSel.innerHTML =
      `<option value="parchment">Parchment chronicle</option>` +
      `<option value="ink">Deep ink scroll</option>`;
    logSel.value = this.engine.settings.logTheme;
    logSel.addEventListener("change", () => {
      this.engine.settings.logTheme = logSel.value as "parchment" | "ink";
      this.onSettingsUpdated();
    });
    logRow.appendChild(logSel);
    container.appendChild(logRow);

    // Tick speed
    const speedRow = document.createElement("div");
    speedRow.className = "setting-row";
    speedRow.innerHTML = `<span>Simulation speed</span>`;
    const speedSel = document.createElement("select");
    speedSel.className = "setting-select";
    for (const rate of [1, 2, 4]) {
      const opt = document.createElement("option");
      opt.value = String(rate);
      opt.textContent = `${rate}x`;
      speedSel.appendChild(opt);
    }
    speedSel.value = String(this.engine.settings.ticksPerSecond);
    speedSel.addEventListener("change", () => {
      this.engine.settings.ticksPerSecond = Number(speedSel.value);
      this.onSettingsUpdated();
    });
    speedRow.appendChild(speedSel);
    container.appendChild(speedRow);

    // Dev toggle: reveal locked ??????? tabs
    const devRow = document.createElement("div");
    devRow.className = "setting-row";
    devRow.innerHTML = `<span>Reveal locked tabs</span>`;
    const devChk = document.createElement("input");
    devChk.type = "checkbox";
    devChk.checked = this.engine.settings.revealAllTabs;
    devChk.addEventListener("change", () => {
      this.engine.settings.revealAllTabs = devChk.checked;
      this.onSettingsUpdated();
    });
    devRow.appendChild(devChk);
    container.appendChild(devRow);

    // Export / Import
    const saveWrap = document.createElement("div");
    saveWrap.className = "save-panel";

    const textarea = document.createElement("textarea");
    textarea.className = "save-box";

    const btnRow = document.createElement("div");
    btnRow.className = "btn-row";

    const exportBtn = this.makeBtn("Export", () => {
      textarea.value = encodeSaveBase64(this.engine.exportSave());
      textarea.select();
      this.saveStatusMessage = "Exported.";
      statusEl.textContent = this.saveStatusMessage;
    });

    const importBtn = this.makeBtn("Import", () => {
      try {
        const parsed = decodeSaveBase64(textarea.value);
        this.engine.loadSave(parsed);
        saveToLocalStorage(parsed);
        this.saveStatusMessage = "Imported.";
        this.onSettingsUpdated();
        this.render();
      } catch {
        this.saveStatusMessage = "Save invalid.";
        statusEl.textContent = this.saveStatusMessage;
      }
    });

    const statusEl = document.createElement("div");
    statusEl.className = "muted";
    statusEl.style.marginTop = "4px";
    statusEl.textContent = this.saveStatusMessage;

    btnRow.append(exportBtn, importBtn);
    saveWrap.append(textarea, btnRow, statusEl);
    container.appendChild(saveWrap);
  }

  private renderTabBar(): HTMLElement {
    const bar = document.createElement("div");
    bar.className = "tab-bar";

    const reveal = this.engine.settings.revealAllTabs;
    const hasSkills = reveal || this.engine.skillSystem.getUnlockedStates().length > 0;
    const hasActions = reveal || this.engine.unlockedActions.size > 0;
    const hasQuests = reveal || this.engine.sceneQuestSystem.quests.size > 0;

    const tabs: Array<{ key: CenterTab; label: string; unlocked: boolean }> = [
      { key: "scene", label: "world", unlocked: true },
      { key: "skills", label: hasSkills ? "skills" : "???????", unlocked: hasSkills },
      { key: "actions", label: hasActions ? "actions" : "???????", unlocked: hasActions },
      { key: "quests", label: hasQuests ? "journal" : "???????", unlocked: hasQuests },
      { key: "settings", label: "settings", unlocked: true },
    ];

    for (const tab of tabs) {
      const btn = document.createElement("button");
      btn.className = `tab-btn ${this.activeTab === tab.key ? "active" : ""} ${!tab.unlocked ? "locked" : ""}`;
      btn.textContent = tab.label;
      btn.addEventListener("click", () => {
        if (!tab.unlocked) return;
        this.activeTab = tab.key;
        this.render();
      });
      bar.appendChild(btn);
    }
    return bar;
  }

  private makeBtn(label: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.className = "flat-btn";
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }
}
