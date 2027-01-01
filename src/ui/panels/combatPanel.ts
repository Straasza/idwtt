import type { GameEngine } from "../../engine/engine.ts";
import { escapeHtml, formatEnemyRank, formatInt, formatStat } from "../format.ts";
import type { TooltipController } from "../tooltip.ts";

/**
 * Top-Center "Active Encounter" panel:
 * - Cinnabar plaque: Combat opponent
 * - Deep Jade plaque: NPC dialogue (with optional END button)
 * - Blank when neither in combat nor dialogue
 * Always displays the current world Area in the bottom banner.
 */
export class CombatPanel {
  private lastRenderKey = "";

  constructor(
    private readonly root: HTMLElement,
    private readonly engine: GameEngine,
    private readonly tooltip: TooltipController,
  ) {}

  private computeRenderKey(): string {
    const c = this.engine.combat;
    const e = c.enemy;
    const d = this.engine.activeDialogue;
    const scene = this.engine.sceneQuestSystem.getCurrentScene();
    const areaName =
      typeof scene.areaName === "function" ? scene.areaName(this.engine) : scene.areaName;

    if (e) {
      return `combat|${c.areaId}|${c.active}|${c.pausedAfterCurrent}|${c.remainingEncounters}|${e.defId}|${e.hp}|${e.hpMax}|${e.str}|${e.agl}|${e.int}|${e.spd}`;
    }
    if (d) {
      const linesSig = d.lines.map((l) => `${l.kind}:${l.text}`).join("|");
      const choiceSig = (d.choices ?? []).map((opt) => `${opt.id}:${opt.label}`).join(",");
      return `dialogue|${areaName}|${d.speaker}|${d.canEnd}|${linesSig}|${choiceSig}`;
    }
    return `idle|${areaName}`;
  }

  render(): void {
    const key = this.computeRenderKey();
    if (key === this.lastRenderKey) return;
    this.lastRenderKey = key;

    const c = this.engine.combat;
    const area = c.areaId ? this.engine.content.areas.get(c.areaId) : undefined;
    const enemy = c.enemy;
    const dialogue = this.engine.activeDialogue;
    const scene = this.engine.sceneQuestSystem.getCurrentScene();
    const areaName = typeof scene.areaName === "function" ? scene.areaName(this.engine) : scene.areaName;

    this.root.innerHTML = "";

    // 1. Combat mode
    if (enemy) {
      const header = document.createElement("div");
      header.className = "plaque-header";
      header.textContent = enemy.name;
      this.tooltip.attach(header, () => ({
        title: enemy.name,
        body: enemy.description,
        footer: `EXP: ${enemy.expReward} | Type: ${enemy.attackStat} (${enemy.damageClass})`,
      }));
      this.root.appendChild(header);

      const lvlRow = document.createElement("div");
      lvlRow.className = "title-row";
      lvlRow.style.cursor = "default";
      lvlRow.textContent = `lvl:${enemy.level}`;
      this.root.appendChild(lvlRow);

      const hpPct = enemy.hpMax > 0 ? Math.max(0, Math.min(100, (enemy.hp / enemy.hpMax) * 100)) : 0;
      const meterStack = document.createElement("div");
      meterStack.className = "meter-stack";
      const hpBar = document.createElement("div");
      hpBar.className = "meter";
      hpBar.innerHTML =
        `<div class="meter-fill hp" style="width:${hpPct.toFixed(1)}%"></div>` +
        `<div class="meter-label">hp: ${formatInt(enemy.hp)}/${formatInt(enemy.hpMax)}</div>`;
      meterStack.appendChild(hpBar);
      this.root.appendChild(meterStack);

      const statStrip = document.createElement("div");
      statStrip.className = "stat-strip";
      statStrip.innerHTML =
        `<div class="stat-cell">STR: ${formatStat(enemy.str)}</div>` +
        `<div class="stat-cell">AGL: ${formatStat(enemy.agl)}</div>` +
        `<div class="stat-cell">INT: ${formatStat(enemy.int)}</div>` +
        `<div class="stat-cell">SPD: ${formatStat(enemy.spd)}</div>`;
      this.root.appendChild(statStrip);

      const rk = formatEnemyRank(enemy.rank);
      const rankRow = document.createElement("div");
      rankRow.className = "rank-row";
      rankRow.innerHTML = `rank: <span style="color:${rk.color}">${escapeHtml(rk.label)}</span>`;
      this.root.appendChild(rankRow);

      const body = document.createElement("div");
      body.className = "combat-body muted";
      body.textContent = c.active ? "" : "[paused]";
      this.root.appendChild(body);

      const controls = document.createElement("div");
      controls.className = "combat-controls";

      const pauseBtn = document.createElement("button");
      pauseBtn.className = "inline-link";
      pauseBtn.innerHTML = `Pause next battle: <span style="color:${c.pausedAfterCurrent ? "#c7473d" : "#3d757a"}">${
        c.pausedAfterCurrent ? "ON" : "OFF"
      }</span>`;
      pauseBtn.addEventListener("click", () => {
        this.engine.combatSystem.togglePauseAfterCurrent();
        this.render();
      });

      const rightBtns = document.createElement("span");
      const resumeBtn = document.createElement("button");
      resumeBtn.className = "inline-link";
      resumeBtn.textContent = "Resume";
      resumeBtn.disabled = c.active;
      resumeBtn.addEventListener("click", () => {
        this.engine.combatSystem.resume(this.engine);
        this.render();
      });

      const retreatBtn = document.createElement("button");
      retreatBtn.className = "inline-link danger";
      retreatBtn.textContent = "Retreat";
      retreatBtn.addEventListener("click", () => this.engine.retreatFromCombat());

      rightBtns.append(resumeBtn, retreatBtn);
      controls.append(pauseBtn, rightBtns);
      this.root.appendChild(controls);

      const banner = document.createElement("div");
      banner.className = "area-banner";
      const rem = c.remainingEncounters < 0 ? "∞" : String(c.remainingEncounters);
      banner.innerHTML = `<span>Area: ${escapeHtml(area?.name ?? areaName)} / ${escapeHtml(rem)}</span><span></span>`;
      this.root.appendChild(banner);
      return;
    }

    // 2. NPC Dialogue mode (persistent lines, JRPG-style top-trim overflow with no scrollbar)
    if (dialogue) {
      const header = document.createElement("div");
      header.className = "plaque-header dialogue-plaque";
      header.textContent = dialogue.speaker;
      this.root.appendChild(header);

      const body = document.createElement("div");
      body.className = "dialogue-body";
      for (const line of dialogue.lines) {
        const lineEl = document.createElement("div");
        lineEl.className = line.kind === "narration" ? "dialogue-line dialogue-narration" : "dialogue-line";
        const rawText = line.kind === "speech"
          ? `"${line.text}"`
          : line.kind === "narration"
          ? `*${line.text}*`
          : line.text;
        this.appendFormattedText(lineEl, rawText);
        body.appendChild(lineEl);
      }
      this.root.appendChild(body);

      if (dialogue.choices && dialogue.choices.length > 0) {
        const optList = document.createElement("div");
        optList.className = "dialogue-options";
        for (const opt of dialogue.choices) {
          const btn = document.createElement("button");
          btn.className = opt.tone === "danger" ? "dialogue-opt-btn danger" : "dialogue-opt-btn";
          btn.textContent = `> ${opt.label}`;
          btn.addEventListener("click", () => opt.action(this.engine));
          optList.appendChild(btn);
        }
        this.root.appendChild(optList);
      }
      if (dialogue.canEnd) {
        const controls = document.createElement("div");
        controls.className = "dialogue-controls";
        const endBtn = document.createElement("button");
        endBtn.className = "flat-btn";
        endBtn.textContent = "END";
        endBtn.addEventListener("click", () => this.engine.closeDialogue());
        controls.appendChild(endBtn);
        this.root.appendChild(controls);
      }

      const banner = document.createElement("div");
      banner.className = "area-banner";
      banner.innerHTML = `<span>Area: ${escapeHtml(areaName)}</span><span></span>`;
      this.root.appendChild(banner);

      // Trim oldest lines from the top if content exceeds box height (no scrolling).
      while (body.scrollHeight > body.clientHeight && body.children.length > 1) {
        body.firstElementChild?.remove();
      }
      return;
    }

    // 3. Idle / blank mode
    const header = document.createElement("div");
    header.className = "plaque-header";
    header.textContent = "-";
    this.root.appendChild(header);

    const body = document.createElement("div");
    body.className = "combat-body";
    this.root.appendChild(body);

    const banner = document.createElement("div");
    banner.className = "area-banner";
    banner.innerHTML = `<span>Area: ${escapeHtml(areaName)}</span><span></span>`;
    this.root.appendChild(banner);
  }

  /** Safely renders inline `**bold**` segments into DOM nodes (zero raw HTML injection). */
  private appendFormattedText(target: HTMLElement, text: string): void {
    const parts = text.split(/(\*\*[^*]+\*\*)/g);
    for (const part of parts) {
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        const strong = document.createElement("strong");
        strong.className = "dialogue-bold";
        strong.textContent = part.slice(2, -2);
        target.appendChild(strong);
      } else if (part.length > 0) {
        target.appendChild(document.createTextNode(part));
      }
    }
  }
}
