import type { GameEngine } from "../../engine/engine.ts";
import { ALL_EQUIP_SLOTS } from "../../engine/types.ts";
import { escapeHtml, formatInt, formatStat, SLOT_LABELS } from "../format.ts";
import type { TooltipController } from "../tooltip.ts";

export type StatsSnapPreviewMode = "base" | "full" | null;

export class PlayerPanel {
  private lastStructKey = "";
  private snapPreview: StatsSnapPreviewMode = null;
  private hpFillEl: HTMLElement | null = null;
  private hpLabelEl: HTMLElement | null = null;
  private enFillEl: HTMLElement | null = null;
  private enLabelEl: HTMLElement | null = null;
  private boreFillEl: HTMLElement | null = null;
  private boreLabelEl: HTMLElement | null = null;
  private expFillEl: HTMLElement | null = null;
  private expLabelEl: HTMLElement | null = null;

  constructor(
    private readonly root: HTMLElement,
    private readonly engine: GameEngine,
    private readonly tooltip: TooltipController,
  ) {}

  setSnapPreview(mode: StatsSnapPreviewMode): void {
    this.snapPreview = mode;
  }

  getSnapPreview(): StatsSnapPreviewMode {
    return this.snapPreview;
  }

  private isExpanded(): boolean {
    if (this.snapPreview === "base") return false;
    if (this.snapPreview === "full") return true;
    const p = this.engine.player;
    return (
      this.engine.getFlag("combatStatsUnlocked", false) ||
      this.engine.getFlag("expUnlocked", false) ||
      this.engine.combat.active ||
      p.statsCounters.kills > 0
    );
  }

  private computeStructKey(): string {
    const p = this.engine.player;
    const d = p.derived;
    const eqSig = Object.entries(p.equipment)
      .map(([k, v]) => `${k}:${v ?? ""}:${p.unlockedSlots[k as keyof typeof p.unlockedSlots] ? 1 : 0}`)
      .join(",");
    const effSig = this.engine.effects.map((e) => `${e.effectId}:${e.remainingTicks}`).join(",");
    const enemyId = this.engine.combat.enemy?.defId ?? "";
    const expUnlocked = this.engine.getFlag("expUnlocked", false);
    const expanded = this.isExpanded();
    return [
      p.name,
      p.level,
      p.titleId,
      d.powerRank,
      formatStat(d.str + d.weaponStr),
      formatStat(d.agl + d.equipAgl),
      formatStat(d.int + d.weaponInt),
      formatStat(d.spd),
      d.critChance.toFixed(3),
      formatStat(d.luck),
      eqSig,
      effSig,
      enemyId,
      expUnlocked,
      expanded,
      this.engine.content.rules.enableBoredom,
    ].join("|");
  }

  private updateMetersInPlace(): void {
    const p = this.engine.player;
    const d = p.derived;
    const hpPct = d.hpMax > 0 ? Math.max(0, Math.min(100, (p.hp / d.hpMax) * 100)) : 0;
    const enPct = d.energyMax > 0 ? Math.max(0, Math.min(100, (p.energy / d.energyMax) * 100)) : 0;
    const expPct = p.expToNext > 0 ? Math.max(0, Math.min(100, (p.exp / p.expToNext) * 100)) : 0;
    const borePct = Math.max(0, Math.min(100, p.boredom));

    if (this.hpFillEl && this.hpLabelEl) {
      this.hpFillEl.style.width = `${hpPct.toFixed(1)}%`;
      this.hpLabelEl.textContent = `hp: ${formatInt(p.hp)}/${formatInt(d.hpMax)}`;
    }
    if (this.enFillEl && this.enLabelEl) {
      this.enFillEl.style.width = `${enPct.toFixed(1)}%`;
      this.enLabelEl.textContent = `energy: ${formatInt(p.energy)}/${formatInt(d.energyMax)} eff: ${
        Math.round(d.efficiency * 100)
      }%`;
    }
    if (this.boreFillEl && this.boreLabelEl) {
      this.boreFillEl.style.width = `${borePct.toFixed(1)}%`;
      this.boreFillEl.className = borePct >= 80 ? "meter-fill boredom boredom-high" : "meter-fill boredom";
      this.boreLabelEl.textContent = `boredom: ${Math.round(borePct)}%`;
    }
    if (this.expFillEl && this.expLabelEl && this.engine.getFlag("expUnlocked", false)) {
      this.expFillEl.style.width = `${expPct.toFixed(1)}%`;
      this.expLabelEl.textContent = `exp: ${formatInt(p.exp)}/${formatInt(p.expToNext)}`;
    }
  }

  render(): void {
    const structKey = this.computeStructKey();
    if (structKey === this.lastStructKey && this.hpFillEl) {
      this.updateMetersInPlace();
      return;
    }
    this.lastStructKey = structKey;

    const p = this.engine.player;
    const d = p.derived;
    const title = this.engine.content.titles.get(p.titleId);

    const hpPct = d.hpMax > 0 ? Math.max(0, Math.min(100, (p.hp / d.hpMax) * 100)) : 0;
    const expPct = p.expToNext > 0 ? Math.max(0, Math.min(100, (p.exp / p.expToNext) * 100)) : 0;
    const enPct = d.energyMax > 0 ? Math.max(0, Math.min(100, (p.energy / d.energyMax) * 100)) : 0;
    const borePct = Math.max(0, Math.min(100, p.boredom));

    this.root.innerHTML = "";

    // Name lacquer plaque
    const header = document.createElement("div");
    header.className = "plaque-header";
    const nameInput = document.createElement("input");
    nameInput.className = "name-input";
    nameInput.value = p.name;
    nameInput.addEventListener("change", () => this.engine.setPlayerName(nameInput.value));
    header.appendChild(nameInput);
    this.root.appendChild(header);

    // Level & title strip
    const titleRow = document.createElement("div");
    titleRow.className = "title-row";
    titleRow.textContent = `lvl:${p.level} '${title?.name ?? "None"}'`;
    titleRow.addEventListener("click", () => this.openTitleModal());
    this.tooltip.attach(titleRow, () => ({
      title: title?.name ?? "Title",
      body: title?.description ?? "",
      footer: "Click to switch title",
    }));
    this.root.appendChild(titleRow);

    // Walnut-framed stepped pixel-bevel resource bars
    const meterStack = document.createElement("div");
    meterStack.className = "meter-stack";

    const hpBar = this.makeMeter("hp", hpPct, `hp: ${formatInt(p.hp)}/${formatInt(d.hpMax)}`);
    this.hpFillEl = hpBar.querySelector(".meter-fill");
    this.hpLabelEl = hpBar.querySelector(".meter-label");
    this.tooltip.attach(hpBar, () => ({
      title: "Health",
      body: "Physical health points.",
      footer: `Growth potential: ${Math.round(p.growthPotential.hp * 100)}%`,
    }));

    const enBar = this.makeMeter(
      "energy",
      enPct,
      `energy: ${formatInt(p.energy)}/${formatInt(d.energyMax)} eff: ${Math.round(d.efficiency * 100)}%`,
    );
    this.enFillEl = enBar.querySelector(".meter-fill");
    this.enLabelEl = enBar.querySelector(".meter-label");
    this.tooltip.attach(enBar, () => ({
      title: "Energy",
      body: "Governs action and combat efficiency.",
      footer: `Drain: ${d.energyDrainPerTick.toFixed(2)}/tick`,
    }));

    meterStack.append(hpBar, enBar);

    this.boreFillEl = null;
    this.boreLabelEl = null;
    if (this.engine.content.rules.enableBoredom) {
      const boreBar = this.makeMeter(
        borePct >= 80 ? "boredom boredom-high" : "boredom",
        borePct,
        `boredom: ${Math.round(borePct)}%`,
      );
      this.boreFillEl = boreBar.querySelector(".meter-fill");
      this.boreLabelEl = boreBar.querySelector(".meter-label");
      this.tooltip.attach(boreBar, () => ({
        title: "Boredom",
        body: "Builds up during repetitive chores and drills.",
        footer: borePct <= 25 ? "Fresh" : borePct <= 50 ? "Neutral" : "Restless",
      }));
      meterStack.append(boreBar);
    }

    const expUnlocked = this.engine.getFlag("expUnlocked", false);
    const expBar = expUnlocked
      ? this.makeMeter("exp", expPct, `exp: ${formatInt(p.exp)}/${formatInt(p.expToNext)}`)
      : this.makeMeter("exp", 0, "???: -/-");
    this.expFillEl = expBar.querySelector(".meter-fill");
    this.expLabelEl = expBar.querySelector(".meter-label");
    if (expUnlocked) {
      this.tooltip.attach(expBar, () => ({
        title: "Experience",
        body: "Progress toward next level.",
        footer: `EXP gain: ${Math.round(d.expGainMult * 100)}% | Current: ${
          Math.round(d.expGainMult * (0.4 + d.efficiency * 0.6) * 100)
        }%`,
      }));
    }

    meterStack.append(expBar);
    this.root.appendChild(meterStack);

    const expanded = this.isExpanded();
    this.root.classList.toggle("is-expanded", expanded);

    // Power rank (unlocks together with crit/luck as one clean height snap)
    if (expanded) {
      const rankRow = document.createElement("div");
      rankRow.className = "rank-row";
      rankRow.textContent = `rank: ${formatInt(d.powerRank)}`;
      this.tooltip.attach(rankRow, () => ({
        title: "Power Rank",
        body: "Your power position in this realm. Lower is stronger.",
      }));
      this.root.appendChild(rankRow);
    }

    // STR / AGL / INT / SPD
    const stats = document.createElement("div");
    stats.className = "stat-strip";
    const statDefs: Array<[string, string, string]> = [
      [`STR: ${formatStat(d.str + d.weaponStr)}`, "Strength", `Base ${formatStat(d.str)} + Weapon ${formatStat(d.weaponStr)}`],
      [`AGL: ${formatStat(d.agl + d.equipAgl)}`, "Agility", `Base ${formatStat(d.agl)} + Gear ${formatStat(d.equipAgl)}`],
      [`INT: ${formatStat(d.int + d.weaponInt)}`, "Intellect", `Base ${formatStat(d.int)} + Gear ${formatStat(d.weaponInt)}`],
      [`SPD: ${formatStat(d.spd)}`, "Speed", "Turn order and multihit rate"],
    ];
    for (const [label, tTitle, tBody] of statDefs) {
      const cell = document.createElement("div");
      cell.className = "stat-cell";
      cell.textContent = label;
      this.tooltip.attach(cell, () => ({ title: tTitle, body: tBody }));
      stats.appendChild(cell);
    }
    this.root.appendChild(stats);

    // Equipment slots (2x5 grid: unlocked slots are crisp; locked slots render as faint parchment outlines)
    const eqGrid = document.createElement("div");
    eqGrid.className = "equip-grid";
    for (const slot of ALL_EQUIP_SLOTS) {
      const unlocked = p.unlockedSlots[slot];
      const cell = document.createElement("div");

      if (!unlocked) {
        cell.className = "equip-slot locked";
        const span = document.createElement("span");
        span.className = "equip-slot-text";
        span.textContent = "---";
        cell.appendChild(span);
        this.tooltip.attach(cell, () => ({
          title: "Locked Slot",
          body: "More equipment slots will unlock later.",
        }));
        eqGrid.appendChild(cell);
        continue;
      }

      const equipped = this.engine.inventorySystem.getEquipped(p, slot);
      cell.className = `equip-slot ${equipped ? "" : "empty"}`;
      const span = document.createElement("span");
      span.className = "equip-slot-text";

      if (equipped) {
        span.textContent = equipped.def.name;
        cell.appendChild(span);
        cell.addEventListener("click", () => this.engine.unequipSlot(slot));
        this.tooltip.attach(cell, () => {
          const dur =
            equipped.instance.durability !== undefined && equipped.instance.maxDurability
              ? `Durability: ${equipped.instance.durability.toFixed(1)}/${equipped.instance.maxDurability}`
              : "";
          return {
            title: `${equipped.def.name} (${SLOT_LABELS[slot]})`,
            body: equipped.def.description,
            footer: [dur, "Click to unequip"].filter(Boolean).join(" | "),
          };
        });
      } else {
        span.textContent = SLOT_LABELS[slot];
        cell.appendChild(span);
      }
      eqGrid.appendChild(cell);
    }
    this.root.appendChild(eqGrid);

    // Hit / Dodge / Crit / Luck strip (unlocks together with rank as one clean height snap)
    if (expanded) {
      const hits = this.engine.combatSystem.getHitChances(p, this.engine.combat.enemy);
      const subFooter = document.createElement("div");
      subFooter.className = "sub-footer";
      subFooter.innerHTML = this.engine.combat.enemy
        ? `<span>hit: ${Math.round(hits.playerHit)}% / dodge: ${Math.round(100 - hits.enemyHit)}%</span>` +
          `<span>crit: ${(d.critChance * 100).toFixed(1)}%</span>`
        : `<span>crit: ${(d.critChance * 100).toFixed(1)}%</span><span>luck: ${formatStat(d.luck)}</span>`;
      this.root.appendChild(subFooter);
    }

    // Active status effects tray (always reserved so transient buffs never jitter panel height)
    const effBar = document.createElement("div");
    effBar.className = "effect-bar";
    if (this.engine.effects.length === 0) {
      this.tooltip.attach(effBar, () => ({
        title: "Active Effects",
        body: "Temporary buffs and status effects appear here.",
      }));
    } else {
      for (const eff of this.engine.effects) {
        const def = this.engine.content.effects.get(eff.effectId);
        if (!def) continue;
        const tag = document.createElement("span");
        tag.className = "effect-tag";
        tag.style.color = def.color;
        tag.textContent = `${def.badge} ${eff.remainingTicks}t`;
        this.tooltip.attach(tag, () => ({
          title: def.name,
          body: def.description,
          footer: `Remaining: ${eff.remainingTicks} ticks`,
        }));
        effBar.appendChild(tag);
      }
    }
    this.root.appendChild(effBar);
  }

  private makeMeter(kind: string, pct: number, label: string): HTMLElement {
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
    header.innerHTML = `<span>SELECT TITLE</span>`;
    const closeBtn = document.createElement("button");
    closeBtn.className = "inline-link";
    closeBtn.style.color = "#f5ebd7";
    closeBtn.textContent = "x";
    closeBtn.addEventListener("click", () => backdrop.remove());
    header.appendChild(closeBtn);
    box.appendChild(header);

    for (const titleId of this.engine.player.unlockedTitleIds) {
      const def = this.engine.content.titles.get(titleId);
      if (!def) continue;
      const row = document.createElement("div");
      row.className = "modal-item";
      const mark = titleId === this.engine.player.titleId ? " *" : "";
      row.textContent = `"${def.name}"${mark}`;
      this.tooltip.attach(row, () => ({ title: def.name, body: def.description }));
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
