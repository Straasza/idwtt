import type { GameEngine } from "../../engine/engine.ts";
import { LUNAR_PHASES } from "../../engine/rules.ts";
import {
  clearLocalStorageSave,
  decodeSaveBase64,
  encodeSaveBase64,
  saveToLocalStorage,
} from "../../engine/save.ts";
import { formatCalendarTime, formatWeekday } from "../../engine/time.ts";
import type { PageBgPreset, WeekdayFormat } from "../../engine/types.ts";
import { escapeHtml, formatInt, PAGE_BG_PRESETS } from "../format.ts";
import type { TooltipController } from "../tooltip.ts";

export type CenterTab = "scene" | "skills" | "actions" | "quests" | "settings";

const TAB_ORDER: readonly CenterTab[] = ["scene", "skills", "actions", "quests", "settings"];

export class CenterPanel {
  private activeTab: CenterTab = "scene";
  private saveStatusMessage = "";
  private headerEl!: HTMLElement;
  private contentEl!: HTMLElement;
  private tabButtons = new Map<CenterTab, HTMLButtonElement>();
  private activeFillEl: HTMLElement | null = null;
  private activeMetaEl: HTMLElement | null = null;
  private lastContentKey = "";
  private lastHeaderKey = "";

  constructor(
    private readonly root: HTMLElement,
    private readonly engine: GameEngine,
    private readonly tooltip: TooltipController,
    private readonly onSettingsUpdated: () => void,
  ) {
    this.mountShell();
  }

  /**
   * Mount static shell + persistent tab buttons once so frequent ticks never
   * destroy a button mid-click.
   */
  private mountShell(): void {
    this.root.innerHTML = "";
    this.headerEl = document.createElement("div");
    this.headerEl.className = "world-header";

    this.contentEl = document.createElement("div");
    this.contentEl.className = "center-content";

    const tabBar = document.createElement("div");
    tabBar.className = "tab-bar";
    for (const key of TAB_ORDER) {
      const btn = document.createElement("button");
      btn.className = "tab-btn";
      btn.addEventListener("click", () => {
        if (btn.classList.contains("locked")) return;
        this.activeTab = key;
        this.render();
      });
      this.tabButtons.set(key, btn);
      tabBar.appendChild(btn);
    }

    this.root.append(this.headerEl, this.contentEl, tabBar);
  }

  /** Fast in-place progress update during 10Hz task ticks (no DOM rebuild). */
  updateTaskProgress(): void {
    if (this.activeTab !== "scene") return;
    const task = this.engine.activeTask;
    if (!task || task.continuous || !this.activeFillEl || !this.activeMetaEl) return;

    const pct = Math.max(0, Math.min(100, (task.elapsedMs / task.durationMs) * 100));
    this.activeFillEl.style.width = `${pct.toFixed(1)}%`;

    const leftSec = Math.max(0, (task.durationMs - task.elapsedMs) / 1000);
    this.activeMetaEl.textContent = task.paused
      ? `${leftSec.toFixed(1)}s [paused]`
      : `${leftSec.toFixed(1)}s [pause]`;
  }

  render(): void {
    this.renderHeader();

    const nextKey = this.computeContentKey();
    if (nextKey === this.lastContentKey) {
      if (this.activeTab === "scene") this.updateTaskProgress();
      this.updateTabBar();
      return;
    }
    this.lastContentKey = nextKey;
    this.activeFillEl = null;
    this.activeMetaEl = null;
    this.contentEl.innerHTML = "";

    if (this.activeTab === "scene") this.renderSceneView(this.contentEl);
    else if (this.activeTab === "skills") this.renderSkillsView(this.contentEl);
    else if (this.activeTab === "actions") this.renderActionsView(this.contentEl);
    else if (this.activeTab === "quests") this.renderQuestsView(this.contentEl);
    else this.renderSettingsView(this.contentEl);

    this.updateTabBar();
  }

  /** Structural signature of the active tab so 1s ticks never nuke open selects or hovered buttons. */
  private computeContentKey(): string {
    if (this.activeTab === "scene") {
      const scene = this.engine.sceneQuestSystem.getCurrentScene();
      const desc =
        typeof scene.description === "function" ? scene.description(this.engine) : scene.description;
      const task = this.engine.activeTask;
      const taskSig = task ? `${task.sceneId}:${task.choiceId}:${task.paused ? "p" : "r"}` : "none";
      const choiceSigs = scene.choices.map((c) => {
        const vis = this.engine.isChoiceVisible(c);
        if (!vis) return `${c.id}:0`;
        const enCheck = this.engine.evaluateChoiceEnabled(c);
        const lbl = this.engine.getChoiceLabel(c);
        return `${c.id}:1:${enCheck.enabled ? 1 : 0}:${enCheck.reason ?? ""}:${lbl}`;
      });
      const shopSig = scene.shop
        ? `|shop:${scene.shop.id}:${this.engine.player.wealth}:${
          scene.shop.items
            .map((entry) => {
              const vis = !entry.showWhen || this.engine.evaluateRequirement(entry.showWhen);
              if (!vis) return `${entry.itemId}:0`;
              const rem = this.engine.getShopStockRemaining(scene.shop!.id, entry.itemId);
              const price = this.engine.getShopItemPrice(entry.price);
              return `${entry.itemId}:1:${price}:${rem ?? "inf"}`;
            })
            .join(",")
        }`
        : "";
      return `scene|${scene.id}|${desc}|${taskSig}|${choiceSigs.join(",")}${shopSig}`;
    }
    if (this.activeTab === "skills") {
      const skSig = this.engine.skillSystem
        .getUnlockedStates()
        .map((s) => `${s.id}:${s.level}:${Math.floor(s.currentXp)}`)
        .join(",");
      return `skills|${skSig}`;
    }
    if (this.activeTab === "actions") {
      const actSig = [...this.engine.unlockedActions]
        .map((id) => {
          const def = this.engine.content.actions.get(id);
          const can = !def?.condition || def.condition(this.engine);
          return `${id}:${this.engine.activeActionId === id ? 1 : 0}:${can ? 1 : 0}`;
        })
        .join(",");
      return `actions|${actSig}`;
    }
    if (this.activeTab === "quests") {
      const qSig = [...this.engine.sceneQuestSystem.quests.values()]
        .map((q) => `${q.id}:${q.status}:${q.completions}:${Object.values(q.progress).join("/")}`)
        .join(",");
      return `quests|${qSig}`;
    }
    const s = this.engine.settings;
    return `settings|${s.layoutPreset}|${s.pageBg}|${s.ticksPerSecond}|${s.revealAllTabs}|${this.saveStatusMessage}`;
  }

  private renderHeader(): void {
    const t = this.engine.time;
    const scene = this.engine.sceneQuestSystem.getCurrentScene();
    const locName =
      typeof scene.locationName === "function" ? scene.locationName(this.engine) : scene.locationName;
    const headerKey = this.engine.content.rules.enableClock
      ? `${locName}|${scene.isIndoors}|${formatCalendarTime(t)}|${t.season}|${t.isDay}|${t.weatherId}|${this.engine.settings.weekdayFormat}`
      : `${locName}|${scene.isIndoors}`;
    if (headerKey === this.lastHeaderKey) return;
    this.lastHeaderKey = headerKey;

    this.headerEl.innerHTML = "";

    const loc = document.createElement("div");
    loc.innerHTML =
      `<div style="font-size:0.8em;color:#f5ebd7">Location:</div>` +
      `<div class="world-location">${
        scene.isIndoors ? `|${escapeHtml(locName)}|` : escapeHtml(locName)
      }</div>`;
    this.headerEl.append(loc);

    if (this.engine.content.rules.enableClock) {
      const weather = this.engine.timeSystem.getCurrentWeather();
      const moon = LUNAR_PHASES[t.lunarPhase] ?? LUNAR_PHASES[0]!;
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
        this.renderHeader();
      });

      right.append(weatherRow, timeRow);
      this.headerEl.append(right);
    }
  }

  private renderSceneView(container: HTMLElement): void {
    const scene = this.engine.sceneQuestSystem.getCurrentScene();

    if (scene.shop) {
      this.renderShopSceneView(container, scene);
      return;
    }

    const descText =
      typeof scene.description === "function" ? scene.description(this.engine) : scene.description;

    if (descText.trim().length > 0) {
      const desc = document.createElement("div");
      desc.className = "scene-desc";
      desc.textContent = descText;
      container.appendChild(desc);
    }

    const list = document.createElement("div");
    list.className = "choice-list";
    const activeTask = this.engine.activeTask;

    for (const choice of scene.choices) {
      if (!this.engine.isChoiceVisible(choice)) continue;

      const enCheck = this.engine.evaluateChoiceEnabled(choice);
      const enabled = enCheck.enabled;
      const isThisTask =
        activeTask !== null &&
        activeTask.sceneId === scene.id &&
        activeTask.choiceId === choice.id;
      const isPaused = isThisTask && activeTask.paused;
      const isRunning = isThisTask && !activeTask.paused;

      const btn = document.createElement("button");
      btn.className = `choice-btn ${choice.tone ? `tone-${choice.tone}` : ""} ${
        isRunning ? "is-running" : isPaused ? "is-paused" : ""
      } ${isRunning && choice.continuous ? "is-continuous" : ""}`;
      btn.disabled = !enabled;

      const labelText = this.engine.getChoiceLabel(choice);
      const disabledHint = !enabled && enCheck.reason ? ` (${enCheck.reason})` : "";

      if (isThisTask && activeTask) {
        const fill = document.createElement("div");
        if (activeTask.continuous) {
          fill.className = "choice-btn-fill is-continuous";
          fill.style.width = "100%";
        } else {
          const pct = Math.max(0, Math.min(100, (activeTask.elapsedMs / activeTask.durationMs) * 100));
          fill.className = "choice-btn-fill";
          fill.style.width = `${pct.toFixed(1)}%`;
          this.activeFillEl = fill;
        }
        btn.appendChild(fill);
      }

      const contentSpan = document.createElement("span");
      contentSpan.className = "choice-btn-content";
      const textSpan = document.createElement("span");
      textSpan.textContent = labelText + disabledHint;
      contentSpan.appendChild(textSpan);

      if (choice.continuous) {
        const meta = document.createElement("span");
        meta.className = "choice-meta";
        meta.textContent = isRunning ? "[stop]" : "∞";
        contentSpan.appendChild(meta);
      } else if (choice.durationSec && choice.durationSec > 0) {
        const meta = document.createElement("span");
        meta.className = "choice-meta";
        if (isThisTask && activeTask) {
          const leftSec = Math.max(0, (activeTask.durationMs - activeTask.elapsedMs) / 1000);
          meta.textContent = activeTask.paused
            ? `${leftSec.toFixed(1)}s [paused]`
            : `${leftSec.toFixed(1)}s [pause]`;
          this.activeMetaEl = meta;
        } else {
          meta.textContent = choice.repeatable
            ? `${choice.durationSec.toFixed(1)}s ∞`
            : `${choice.durationSec.toFixed(1)}s`;
        }
        contentSpan.appendChild(meta);
      }

      btn.appendChild(contentSpan);

      if (choice.description) {
        this.tooltip.attach(btn, () => ({
          title: labelText,
          body: choice.description!,
        }));
      }

      btn.addEventListener("click", () => this.engine.triggerChoice(choice.id));
      list.appendChild(btn);
    }

    container.appendChild(list);
  }

  /**
   * Minimalist Proto23-style shop layout:
   * - Scrollable 1-line stock rows (click row to buy 1; hover reveals 1/5/10/M batch controls)
   * - Back/exit choice pinned to the bottom directly above the tab bar
   */
  private renderShopSceneView(
    container: HTMLElement,
    scene: ReturnType<GameEngine["sceneQuestSystem"]["getCurrentScene"]>,
  ): void {
    const shop = scene.shop!;
    const shell = document.createElement("div");
    shell.className = "shop-shell";

    const colHead = document.createElement("div");
    colHead.className = "shop-col-head";
    colHead.innerHTML =
      `<span>Item</span><span class="shop-col-right">Price</span><span class="shop-col-right">Stock</span>`;
    shell.appendChild(colHead);

    const body = document.createElement("div");
    body.className = "shop-body";

    const visibleItems = shop.items.filter(
      (entry) => !entry.showWhen || this.engine.evaluateRequirement(entry.showWhen),
    );

    if (visibleItems.length === 0) {
      const empty = document.createElement("div");
      empty.className = "shop-empty";
      empty.textContent = "Nothing in stock";
      body.appendChild(empty);
    } else {
      for (const entry of visibleItems) {
        const def = this.engine.content.items.get(entry.itemId);
        if (!def) continue;
        const rem = this.engine.getShopStockRemaining(shop.id, entry.itemId);
        const price = this.engine.getShopItemPrice(entry.price);
        const soldOut = rem !== null && rem <= 0;
        const wealth = this.engine.player.wealth;
        const maxByWealth = price > 0 ? Math.floor(wealth / price) : 99;
        const maxBuy = rem === null ? maxByWealth : Math.min(rem, maxByWealth);
        const canBuyOne = !soldOut && maxBuy >= 1;

        const row = document.createElement("div");
        row.className = `shop-row ${soldOut ? "is-sold-out" : !canBuyOne ? "is-unaffordable" : "is-buyable"}`;

        const nameCell = document.createElement("div");
        nameCell.className = "shop-name-cell";

        const nameEl = document.createElement("span");
        nameEl.className = "shop-item-name";
        nameEl.textContent = def.name;
        nameCell.appendChild(nameEl);

        if (!soldOut) {
          const quickBar = document.createElement("span");
          quickBar.className = "shop-quick-bar";
          const batches: Array<[string, number]> = [
            ["1", 1],
            ["5", 5],
            ["10", 10],
            ["M", maxBuy],
          ];
          for (const [tag, qty] of batches) {
            const b = document.createElement("button");
            b.className = "shop-qty-btn";
            b.textContent = tag;
            const ok = qty >= 1 && maxBuy >= qty;
            b.disabled = !ok;
            b.addEventListener("click", (ev) => {
              ev.stopPropagation();
              if (!ok) return;
              this.tooltip.hide();
              this.engine.buyShopItem(shop.id, entry.itemId, qty);
            });
            quickBar.appendChild(b);
          }
          nameCell.appendChild(quickBar);
        }

        const priceEl = document.createElement("span");
        priceEl.className = "shop-item-price";
        priceEl.textContent = `${price}c`;

        const stockEl = document.createElement("span");
        stockEl.className = "shop-item-stock";
        stockEl.textContent = soldOut ? "sold out" : rem === null ? "∞" : String(rem);

        if (canBuyOne) {
          row.addEventListener("click", () => {
            this.tooltip.hide();
            this.engine.buyShopItem(shop.id, entry.itemId, 1);
          });
        }

        this.tooltip.attach(row, () => ({
          title: def.name,
          body: def.description,
          footer: `Price: ${price}c | Stock: ${rem === null ? "Unlimited" : rem}${
            entry.restock === "daily" ? " (restocks daily)" : ""
          }${canBuyOne ? " | Click to buy 1" : ""}`,
        }));

        row.append(nameCell, priceEl, stockEl);
        body.appendChild(row);
      }
    }

    shell.appendChild(body);

    // Bottom-aligned navigation/exit choices pinned right above the tab bar
    const footerList = document.createElement("div");
    footerList.className = "shop-footer-choices";
    for (const choice of scene.choices) {
      if (!this.engine.isChoiceVisible(choice)) continue;
      const enCheck = this.engine.evaluateChoiceEnabled(choice);
      const btn = document.createElement("button");
      btn.className = `choice-btn ${choice.tone ? `tone-${choice.tone}` : ""}`;
      btn.disabled = !enCheck.enabled;
      const labelText = this.engine.getChoiceLabel(choice);
      const disabledHint = !enCheck.enabled && enCheck.reason ? ` (${enCheck.reason})` : "";
      btn.textContent = labelText + disabledHint;
      btn.addEventListener("click", () => this.engine.triggerChoice(choice.id));
      footerList.appendChild(btn);
    }
    shell.appendChild(footerList);

    container.appendChild(shell);
  }

  /** Ultra-dense 1-line 3-column Proto23-style skill table strips. */
  private renderSkillsView(container: HTMLElement): void {
    const hdr = document.createElement("div");
    hdr.className = "section-bar";
    hdr.textContent = "Skills";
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
          title: `${def.name} (lvl ${st.level})`,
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
    hdr.textContent = "Action List";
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
    hdr.textContent = "Journal";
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
      block.className = st.status === "completed"
        ? "quest-block quest-done"
        : st.status === "ready"
        ? "quest-block quest-ready"
        : "quest-block";

      const objHtml = def.objectives
        .map((o) => {
          const cur = st.progress[o.id] ?? 0;
          return `<div>- ${escapeHtml(o.description)}: ${cur}/${o.target}</div>`;
        })
        .join("");

      const statusClass = st.status === "completed"
        ? "quest-status-done"
        : st.status === "ready"
        ? "quest-status-ready"
        : "quest-status-active";
      const statusText = st.status === "ready" ? "ready to turn in" : st.status;

      const questDesc =
        typeof def.description === "function" ? def.description(this.engine) : def.description;
      const readyLine = st.status === "ready" && def.readyHint
        ? `<div class="quest-ready-hint">- ${escapeHtml(def.readyHint)}</div>`
        : "";

      const showDailyTag =
        def.repeatable === "daily" && (!def.hideDailyTagOnFirst || st.completions >= 1);
      const displayTitle = showDailyTag ? `[Daily] ${def.name}` : def.name;

      block.innerHTML =
        `<div class="quest-head">` +
        `<span>${escapeHtml(displayTitle)}</span>` +
        `<span class="${statusClass}">[${statusText}]</span>` +
        `</div>` +
        `<div class="muted">${escapeHtml(questDesc)}</div>` +
        objHtml +
        readyLine +
        `<div class="muted">Reward: ${escapeHtml(def.rewardSummary)}</div>`;
      container.appendChild(block);
    }
  }

  private renderSettingsView(container: HTMLElement): void {
    const hdr = document.createElement("div");
    hdr.className = "section-bar";
    hdr.textContent = "Settings";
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

    // Page background preset (user-facing setting)
    const bgRow = document.createElement("div");
    bgRow.className = "setting-row";
    bgRow.innerHTML = `<span>Background color</span>`;
    const bgSel = document.createElement("select");
    bgSel.className = "setting-select";
    for (const preset of PAGE_BG_PRESETS) {
      const opt = document.createElement("option");
      opt.value = preset.id;
      opt.textContent = preset.label;
      bgSel.appendChild(opt);
    }
    bgSel.value = this.engine.settings.pageBg;
    bgSel.addEventListener("change", () => {
      this.engine.settings.pageBg = bgSel.value as PageBgPreset;
      this.onSettingsUpdated();
    });
    bgRow.appendChild(bgSel);
    container.appendChild(bgRow);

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

    // Chapter state switcher (Ch.0 Servant Tutorial vs Ch.1 Sandbox)
    const chapRow = document.createElement("div");
    chapRow.className = "setting-row";
    chapRow.innerHTML = `<span>Test chapter state</span>`;
    const chapBtns = document.createElement("div");
    chapBtns.className = "utility-group";
    const ch0Btn = this.makeBtn("Ch.0 Tutorial", () => {
      clearLocalStorageSave();
      this.engine.hardReset();
      if (this.engine.settings.autosave) {
        saveToLocalStorage(this.engine.exportSave());
      }
      this.activeTab = "scene";
      this.onSettingsUpdated();
    });
    const ch1Btn = this.makeBtn("Ch.1 Sandbox", () => {
      clearLocalStorageSave();
      this.engine.enterChapter1Sandbox();
      if (this.engine.settings.autosave) {
        saveToLocalStorage(this.engine.exportSave());
      }
      this.activeTab = "scene";
      this.onSettingsUpdated();
    });
    chapBtns.append(ch0Btn, ch1Btn);
    chapRow.appendChild(chapBtns);
    container.appendChild(chapRow);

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

  private updateTabBar(): void {
    const reveal = this.engine.settings.revealAllTabs;
    const hasSkills = true; // Skills tab is always accessible from the start
    const hasActions = reveal || this.engine.unlockedActions.size > 0;
    const hasQuests = reveal || this.engine.sceneQuestSystem.quests.size > 0;

    const specs: Record<CenterTab, { label: string; unlocked: boolean }> = {
      scene: { label: "world", unlocked: true },
      skills: { label: "skills", unlocked: hasSkills },
      actions: { label: hasActions ? "actions" : "???????", unlocked: hasActions },
      quests: { label: hasQuests ? "journal" : "???????", unlocked: hasQuests },
      settings: { label: "settings", unlocked: true },
    };

    for (const key of TAB_ORDER) {
      const btn = this.tabButtons.get(key);
      if (!btn) continue;
      const spec = specs[key];
      btn.textContent = spec.label;
      btn.classList.toggle("active", this.activeTab === key);
      btn.classList.toggle("locked", !spec.unlocked);
    }
  }

  private makeBtn(label: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.className = "flat-btn";
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }
}
