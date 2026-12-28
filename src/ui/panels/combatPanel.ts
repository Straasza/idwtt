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
      header.className = "bar-header";
      header.textContent = "Combat";
      this.root.appendChild(header);

      const idle = document.createElement("div");
      idle.className = "combat-idle";
      idle.innerHTML =
        `<div>No active opponent.</div>` +
        `<div class="muted" style="margin-top:6px">Head to the Courtyard to start a drill or endless spar.</div>`;
      this.root.appendChild(idle);

      const banner = document.createElement("div");
      banner.className = "area-banner";
      banner.innerHTML = `<span>Area: Safe Zone</span><span>—</span>`;
      this.root.appendChild(banner);
      return;
    }

    // Enemy name header
    const header = document.createElement("div");
    header.className = "bar-header";
    header.textContent = `${enemy.name} (Lv.${enemy.level})`;
    this.tooltip.attach(header, () => ({
      title: enemy.name,
      body: enemy.description,
      footer: `EXP Reward: ${enemy.expReward} · Attack: ${enemy.attackStat} (${enemy.damageClass})`,
    }));
    this.root.appendChild(header);

    // Enemy HP bar
    const hpPct = enemy.hpMax > 0 ? Math.max(0, Math.min(100, (enemy.hp / enemy.hpMax) * 100)) : 0;
    const hpBar = document.createElement("div");
    hpBar.className = "meter";
    hpBar.innerHTML =
      `<div class="meter-fill hp" style="width:${hpPct.toFixed(1)}%"></div>` +
      `<div class="meter-label">HP: ${formatInt(enemy.hp)} / ${formatInt(enemy.hpMax)}</div>`;
    this.root.appendChild(hpBar);

    // Enemy Stats
    const statStrip = document.createElement("div");
    statStrip.className = "stat-strip";
    statStrip.innerHTML =
      `<div class="stat-cell">STR:${formatStat(enemy.str)}</div>` +
      `<div class="stat-cell">AGL:${formatStat(enemy.agl)}</div>` +
      `<div class="stat-cell">INT:${formatStat(enemy.int)}</div>` +
      `<div class="stat-cell">SPD:${formatStat(enemy.spd)}</div>`;
    this.root.appendChild(statStrip);

    // Rank row
    const rk = formatEnemyRank(enemy.rank);
    const rankRow = document.createElement("div");
    rankRow.className = "rank-row";
    rankRow.innerHTML = `rank: <span style="color:${rk.color}">${escapeHtml(rk.label)}</span>`;
    this.root.appendChild(rankRow);

    // Middle status / description
    const body = document.createElement("div");
    body.className = "combat-body";
    const statusText = c.active
      ? "Auto-battling each tick..."
      : "Battle paused. Click Resume or Retreat.";
    body.innerHTML =
      `<div class="muted" style="text-align:center">${escapeHtml(enemy.description)}</div>` +
      `<div style="text-align:center;color:${c.active ? "#8dff9b" : "#ffd966"}">${statusText}</div>`;
    this.root.appendChild(body);

    // Controls: Pause next battle / Resume / Retreat
    const controls = document.createElement("div");
    controls.className = "combat-controls";

    const pauseBtn = document.createElement("button");
    pauseBtn.className = "mini-btn";
    pauseBtn.innerHTML = `Pause next: <span style="color:${c.pausedAfterCurrent ? "#ff6e6e" : "#6df28a"}">${
      c.pausedAfterCurrent ? "ON" : "OFF"
    }</span>`;
    pauseBtn.addEventListener("click", () => {
      this.engine.combatSystem.togglePauseAfterCurrent();
      this.render();
    });

    const resumeBtn = document.createElement("button");
    resumeBtn.className = "mini-btn";
    resumeBtn.textContent = "Resume";
    resumeBtn.disabled = c.active;
    resumeBtn.addEventListener("click", () => {
      this.engine.combatSystem.resume(this.engine);
      this.render();
    });

    const retreatBtn = document.createElement("button");
    retreatBtn.className = "mini-btn";
    retreatBtn.style.color = "#ff9c9c";
    retreatBtn.textContent = "Retreat";
    retreatBtn.addEventListener("click", () => this.engine.retreatFromCombat());

    controls.append(pauseBtn, resumeBtn, retreatBtn);
    this.root.appendChild(controls);

    // Area progress banner
    const banner = document.createElement("div");
    banner.className = "area-banner";
    const rem = c.remainingEncounters < 0 ? "∞" : String(c.remainingEncounters);
    banner.innerHTML =
      `<span>Area: ${escapeHtml(area?.name ?? "Unknown")}</span>` +
      `<span>Left: ${escapeHtml(rem)}</span>`;
    this.root.appendChild(banner);
  }
}
