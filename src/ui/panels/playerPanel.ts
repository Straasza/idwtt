import type { GameEngine } from "../../engine/engine.ts";
import { ALL_EQUIP_SLOTS } from "../../engine/types.ts";
import { escapeHtml, formatInt, formatStat, SLOT_LABELS } from "../format.ts";
import type { TooltipController } from "../tooltip.ts";

export class PlayerPanel {
  constructor(
    private readonly root: HTMLElement,
    private readonly engine: GameEngine,
    private readonly tooltip: TooltipController,
  ) {}

  render(): void {
    const p = this.engine.player;
    const d = p.derived;
    const title = this.engine.content.titles.get(p.titleId);

    const hpPct = d.hpMax > 0 ? Math.max(0, Math.min(100, (p.hp / d.hpMax) * 100)) : 0;
    const expPct = p.expToNext > 0 ? Math.max(0, Math.min(100, (p.exp / p.expToNext) * 100)) : 0;
    const enPct = d.energyMax > 0 ? Math.max(0, Math.min(100, (p.energy / d.energyMax) * 100)) : 0;

    this.root.innerHTML = "";

    // Name header
    const header = document.createElement("div");
    header.className = "bar-header";
    const nameInput = document.createElement("input");
    nameInput.className = "name-input";
    nameInput.value = p.name;
    nameInput.title = "Click to rename character";
    nameInput.addEventListener("change", () => this.engine.setPlayerName(nameInput.value));
    header.appendChild(nameInput);
    this.root.appendChild(header);

    // Level & title picker
    const titleRow = document.createElement("div");
    titleRow.className = "title-row";
    titleRow.textContent = `lvl: ${p.level} '${title?.name ?? "None"}'`;
    titleRow.addEventListener("click", () => this.openTitleModal());
    this.tooltip.attach(titleRow, () => ({
      title: title?.name ?? "Title",
      body: title?.description ?? "Click to switch unlocked titles.",
      footer: "Click to open title selector",
    }));
    this.root.appendChild(titleRow);

    // HP / EXP / Energy bars
    const hpBar = this.makeMeter(
      "hp",
      hpPct,
      `HP: ${formatInt(p.hp)} / ${formatInt(d.hpMax)}`,
    );
    this.tooltip.attach(hpBar, () => ({
      title: "Health",
      body: "Physical health points. Reach 0 and you retreat back to safety.",
      footer: `Growth potential: ${Math.round(p.growthPotential.hp * 100)}%`,
    }));
    this.root.appendChild(hpBar);

    const expBar = this.makeMeter(
      "exp",
      expPct,
      `EXP: ${formatInt(p.exp)} / ${formatInt(p.expToNext)}`,
    );
    this.tooltip.attach(expBar, () => ({
      title: "Experience",
      body: "Combat and milestone experience toward your next character level.",
      footer: `EXP Gain: ${Math.round(d.expGainMult * 100)}% · Effective: ${
        Math.round(d.expGainMult * (0.4 + d.efficiency * 0.6) * 100)
      }%`,
    }));
    this.root.appendChild(expBar);

    const enBar = this.makeMeter(
      "energy",
      enPct,
      `Energy: ${formatInt(p.energy)} / ${formatInt(d.energyMax)}  eff: ${Math.round(d.efficiency * 100)}%`,
    );
    this.tooltip.attach(enBar, () => ({
      title: "Energy Meter",
      body: "Governs action & combat efficiency. Eat snacks or rest to keep it high.",
      footer: `Drain rate: ${d.energyDrainPerTick.toFixed(2)}/tick`,
    }));
    this.root.appendChild(enBar);

    // Power Rank
    const rankRow = document.createElement("div");
    rankRow.className = "rank-row";
    rankRow.textContent = `rank: ${formatInt(d.powerRank)}`;
    this.tooltip.attach(rankRow, () => ({
      title: "Power Rank",
      body: "Your rough power position in the world. Lower numbers mean stronger.",
    }));
    this.root.appendChild(rankRow);

    // STR / AGL / INT / SPD
    const stats = document.createElement("div");
    stats.className = "stat-strip";
    const statDefs: Array<[string, string, string]> = [
      [
        `STR:${formatStat(d.str + d.weaponStr)}`,
        "Physical Strength",
        `Base ${formatStat(d.str)} + Weapon ${formatStat(d.weaponStr)}`,
      ],
      [
        `AGL:${formatStat(d.agl + d.equipAgl)}`,
        "Agility",
        `Base ${formatStat(d.agl)} + Gear ${formatStat(d.equipAgl)} · Hit & Dodge`,
      ],
      [
        `INT:${formatStat(d.int + d.weaponInt)}`,
        "Intellect",
        `Base ${formatStat(d.int)} + Gear ${formatStat(d.weaponInt)} · Magic`,
      ],
      [`SPD:${formatStat(d.spd)}`, "Speed", "Controls turn order & multihit speed accumulation"],
    ];
    for (const [label, tTitle, tBody] of statDefs) {
      const cell = document.createElement("div");
      cell.className = "stat-cell";
      cell.textContent = label;
      this.tooltip.attach(cell, () => ({ title: tTitle, body: tBody }));
      stats.appendChild(cell);
    }
    this.root.appendChild(stats);

    // 10 Equipment slots
    const eqGrid = document.createElement("div");
    eqGrid.className = "equip-grid";
    for (const slot of ALL_EQUIP_SLOTS) {
      const unlocked = p.unlockedSlots[slot];
      const equipped = this.engine.inventorySystem.getEquipped(p, slot);
      const cell = document.createElement("div");
      cell.className = `equip-slot ${!unlocked ? "locked" : equipped ? "" : "empty"}`;

      if (!unlocked) {
        cell.textContent = "∥ LOCKED ∥";
      } else if (equipped) {
        cell.textContent = equipped.def.name;
        cell.addEventListener("click", () => this.engine.unequipSlot(slot));
        this.tooltip.attach(cell, () => {
          const dur =
            equipped.instance.durability !== undefined && equipped.instance.maxDurability
              ? `Durability: ${equipped.instance.durability.toFixed(1)}/${equipped.instance.maxDurability}`
              : "";
          return {
            title: `${equipped.def.name} (${SLOT_LABELS[slot]})`,
            body: equipped.def.description,
            footer: [dur, "Click to unequip"].filter(Boolean).join(" · "),
          };
        });
      } else {
        cell.textContent = SLOT_LABELS[slot];
      }
      eqGrid.appendChild(cell);
    }
    this.root.appendChild(eqGrid);

    // Crit / Hit preview footer
    const hits = this.engine.combatSystem.getHitChances(p, this.engine.combat.enemy);
    const subFooter = document.createElement("div");
    subFooter.className = "sub-footer";
    subFooter.innerHTML =
      `<span>Crit: ${(d.critChance * 100).toFixed(1)}% · Luck: ${formatStat(d.luck)}</span>` +
      (this.engine.combat.enemy
        ? `<span>Hit: ${Math.round(hits.playerHit)}% / E.Hit: ${Math.round(hits.enemyHit)}%</span>`
        : `<span class="muted">Idle</span>`);
    this.root.appendChild(subFooter);

    // Active status effects strip
    const effBar = document.createElement("div");
    effBar.className = "effect-bar";
    if (this.engine.effects.length === 0) {
      const none = document.createElement("span");
      none.className = "muted";
      none.textContent = "No active statuses";
      effBar.appendChild(none);
    } else {
      for (const eff of this.engine.effects) {
        const def = this.engine.content.effects.get(eff.effectId);
        if (!def) continue;
        const badge = document.createElement("span");
        badge.className = "effect-badge";
        badge.style.color = def.color;
        badge.textContent = `${def.badge} ${eff.remainingTicks}t`;
        this.tooltip.attach(badge, () => ({
          title: def.name,
          body: def.description,
          footer: `Remaining: ${eff.remainingTicks} ticks`,
        }));
        effBar.appendChild(badge);
      }
    }
    this.root.appendChild(effBar);
  }

  private makeMeter(kind: "hp" | "exp" | "energy", pct: number, label: string): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "meter";
    wrap.innerHTML =
      `<div class="meter-fill ${kind}" style="width:${pct.toFixed(1)}%"></div>` +
      `<div class="meter-label">${escapeHtml(label)}</div>`;
    return wrap;
  }

  private openTitleModal(): void {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";

    const box = document.createElement("div");
    box.className = "modal-box";

    const header = document.createElement("div");
    header.className = "modal-header";
    header.innerHTML = `<span>SELECT YOUR TITLE</span>`;
    const closeBtn = document.createElement("button");
    closeBtn.className = "mini-btn";
    closeBtn.textContent = "✕";
    closeBtn.addEventListener("click", () => backdrop.remove());
    header.appendChild(closeBtn);
    box.appendChild(header);

    for (const titleId of this.engine.player.unlockedTitleIds) {
      const def = this.engine.content.titles.get(titleId);
      if (!def) continue;
      const row = document.createElement("div");
      row.className = "modal-item";
      row.innerHTML =
        `<div><strong>"${escapeHtml(def.name)}"</strong>` +
        (titleId === this.engine.player.titleId ? ` <span class="badge badge-active">Active</span>` : "") +
        `</div><div class="muted">${escapeHtml(def.description)}</div>`;
      row.addEventListener("click", () => {
        this.engine.selectTitle(titleId);
        backdrop.remove();
      });
      box.appendChild(row);
    }

    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop) backdrop.remove();
    });
    backdrop.appendChild(box);
    document.body.appendChild(backdrop);
  }
}
