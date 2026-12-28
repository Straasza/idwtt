import type { GameEngine } from "../../engine/engine.ts";
import { escapeHtml, formatEnemyRank, formatInt, formatStat } from "../format.ts";
import type { TooltipController } from "../tooltip.ts";

export class CombatPanel {
  constructor(
    private readonly root: HTMLElement,
    private readonly engine: GameEngine,
    private readonly tooltip: TooltipController,
  ) {}

  render(): void {
    const c = this.engine.combat;
    const area = c.areaId ? this.engine.content.areas.get(c.areaId) : undefined;
    const enemy = c.enemy;

    this.root.innerHTML = "";

    if (!enemy) {
      const header = document.createElement("div");
      header.className = "plaque-header";
      header.textContent = "-";
      this.root.appendChild(header);

      const body = document.createElement("div");
      body.className = "combat-body";
      this.root.appendChild(body);

      const banner = document.createElement("div");
      banner.className = "area-banner";
      banner.innerHTML = `<span>Area: None</span><span></span>`;
      this.root.appendChild(banner);
      return;
    }

    // Enemy name plaque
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

    // Enemy HP bar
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

    // Enemy stats
    const statStrip = document.createElement("div");
    statStrip.className = "stat-strip";
    statStrip.innerHTML =
      `<div class="stat-cell">STR: ${formatStat(enemy.str)}</div>` +
      `<div class="stat-cell">AGL: ${formatStat(enemy.agl)}</div>` +
      `<div class="stat-cell">INT: ${formatStat(enemy.int)}</div>` +
      `<div class="stat-cell">SPD: ${formatStat(enemy.spd)}</div>`;
    this.root.appendChild(statStrip);

    // Enemy rank
    const rk = formatEnemyRank(enemy.rank);
    const rankRow = document.createElement("div");
    rankRow.className = "rank-row";
    rankRow.innerHTML = `rank: <span style="color:${rk.color}">${escapeHtml(rk.label)}</span>`;
    this.root.appendChild(rankRow);

    // Middle flavor space
    const body = document.createElement("div");
    body.className = "combat-body muted";
    body.textContent = c.active ? "" : "[paused]";
    this.root.appendChild(body);

    // Controls: Pause next battle / Resume / Retreat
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

    // Area progress banner
    const banner = document.createElement("div");
    banner.className = "area-banner";
    const rem = c.remainingEncounters < 0 ? "∞" : String(c.remainingEncounters);
    banner.innerHTML = `<span>Area: ${escapeHtml(area?.name ?? "None")} / ${escapeHtml(rem)}</span><span></span>`;
    this.root.appendChild(banner);
  }
}
