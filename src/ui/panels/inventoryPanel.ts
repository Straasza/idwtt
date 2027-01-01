import type { GameEngine } from "../../engine/engine.ts";
import type { InventoryItemInstance, ItemDef } from "../../engine/types.ts";
import { escapeHtml, splitCoins } from "../format.ts";
import type { TooltipController } from "../tooltip.ts";

type FilterTab = "all" | "weapon" | "equip" | "consumable" | "other";
type SortMode = "name" | "amount" | "category";

export class InventoryPanel {
  private filter: FilterTab = "all";
  private sortMode: SortMode = "name";
  private sortAsc = true;
  private lastRenderKey = "";

  constructor(
    private readonly root: HTMLElement,
    private readonly engine: GameEngine,
    private readonly tooltip: TooltipController,
  ) {}

  private computeRenderKey(): string {
    const p = this.engine.player;
    const eqSig = Object.values(p.equipment).join(",");
    const itemsSig = this.engine.inventory
      .map((i) => `${i.uid}:${i.itemId}:${i.amount}:${i.durability?.toFixed(1) ?? ""}`)
      .join("|");
    return `${this.filter}|${this.sortMode}|${this.sortAsc}|${p.wealth}|${eqSig}|${itemsSig}`;
  }

  render(): void {
    const key = this.computeRenderKey();
    if (key === this.lastRenderKey) return;
    this.lastRenderKey = key;

    this.root.innerHTML = "";

    // Filter tabs (ALL / WPN / EQP / USE / OTHER)
    const tabs = document.createElement("div");
    tabs.className = "inv-tabs";
    const tabDefs: Array<[FilterTab, string]> = [
      ["all", "ALL"],
      ["weapon", "WPN"],
      ["equip", "EQP"],
      ["consumable", "USE"],
      ["other", "OTHER"],
    ];
    for (const [key, label] of tabDefs) {
      const btn = document.createElement("button");
      btn.className = `inv-tab-btn ${this.filter === key ? "active" : ""}`;
      btn.textContent = label;
      btn.addEventListener("click", () => {
        this.filter = key;
        this.render();
      });
      tabs.appendChild(btn);
    }
    this.root.appendChild(tabs);

    // Dense 1-line click-to-use/equip rows
    const list = document.createElement("div");
    list.className = "inv-list";

    const entries = this.engine.inventory
      .map((inst) => ({ inst, def: this.engine.content.items.get(inst.itemId) }))
      .filter((x): x is { inst: InventoryItemInstance; def: ItemDef } => Boolean(x.def))
      .filter(({ def }) => this.matchesFilter(def))
      .sort((a, b) => this.compareEntries(a, b));

    for (const { inst, def } of entries) {
      const eqSlot = this.engine.inventorySystem.isEquipped(this.engine.player, inst.uid);
      const row = document.createElement("div");
      row.className = "inv-item";

      const nameSpan = document.createElement("span");
      nameSpan.className = this.categoryClass(def);
      nameSpan.textContent = def.name;

      const right = document.createElement("span");
      right.className = "inv-right";

      if (def.stackable) {
        const qty = document.createElement("span");
        qty.className = "inv-qty";
        qty.textContent = `x${inst.amount}`;
        right.appendChild(qty);
      }

      if (eqSlot) {
        const eq = document.createElement("span");
        eq.className = "eq-tag";
        eq.textContent = "E";
        right.appendChild(eq);
      }

      if (this.engine.isItemDiscardable(def.id)) {
        const delBtn = document.createElement("button");
        delBtn.className = "inv-del";
        delBtn.textContent = "x";
        delBtn.title = "Discard";
        delBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          this.tooltip.hide();
          this.engine.discardItem(inst.uid, 1);
        });
        right.appendChild(delBtn);
      }

      row.addEventListener("click", () => {
        this.tooltip.hide();
        this.engine.useItem(inst.uid);
      });

      row.append(nameSpan, right);
      this.tooltip.attach(row, () => {
        const hints: string[] = [];
        if (inst.durability !== undefined && inst.maxDurability) {
          hints.push(`Durability: ${inst.durability.toFixed(1)}/${inst.maxDurability}`);
        }
        if (def.stats) {
          const parts = Object.entries(def.stats).map(([k, v]) => `${k.toUpperCase()} ${v > 0 ? "+" : ""}${v}`);
          if (parts.length) hints.push(parts.join(", "));
        }
        if (def.equipSlot) hints.push(eqSlot ? "Click to unequip" : "Click to equip");
        else if (def.category === "consumable") hints.push("Click to use");
        if (!this.engine.isItemDiscardable(def.id)) hints.push("Quest item (cannot discard)");
        return {
          title: def.name,
          body: def.description,
          footer: hints.join(" | ") || undefined,
        };
      });
      list.appendChild(row);
    }
    this.root.appendChild(list);

    // Bottom sort buttons + currency coins
    const footer = document.createElement("div");
    footer.className = "inv-footer";

    const sortGroup = document.createElement("div");
    const sortDefs: Array<[SortMode, string]> = [
      ["name", "A-Z"],
      ["amount", "1-9"],
      ["category", "TPE"],
    ];
    for (const [mode, lbl] of sortDefs) {
      const btn = document.createElement("button");
      btn.className = "sort-btn";
      btn.textContent = lbl;
      btn.addEventListener("click", () => {
        if (this.sortMode === mode) this.sortAsc = !this.sortAsc;
        else {
          this.sortMode = mode;
          this.sortAsc = true;
        }
        this.render();
      });
      sortGroup.appendChild(btn);
    }

    const coins = splitCoins(this.engine.player.wealth);
    const coinBox = document.createElement("div");
    coinBox.className = "coin-display";
    coinBox.innerHTML =
      `<span class="coin-gold">●${escapeHtml(String(coins.gold))}</span>` +
      `<span class="coin-silver">●${escapeHtml(String(coins.silver))}</span>` +
      `<span class="coin-copper">●${escapeHtml(String(coins.copper))}</span>`;

    footer.append(sortGroup, coinBox);
    this.root.appendChild(footer);
  }

  private categoryClass(def: ItemDef): string {
    if (def.category === "weapon") return "inv-cat-weapon";
    if (def.category === "armor" || def.category === "shield" || def.category === "accessory") {
      return "inv-cat-armor";
    }
    if (def.category === "consumable") return "inv-cat-consumable";
    if (def.category === "key") return "inv-cat-key";
    return "inv-cat-material";
  }

  private matchesFilter(def: ItemDef): boolean {
    if (this.filter === "all") return true;
    if (this.filter === "weapon") return def.category === "weapon";
    if (this.filter === "equip") {
      return def.category === "armor" || def.category === "shield" || def.category === "accessory";
    }
    if (this.filter === "consumable") return def.category === "consumable";
    return def.category === "material" || def.category === "key";
  }

  private compareEntries(
    a: { inst: InventoryItemInstance; def: ItemDef },
    b: { inst: InventoryItemInstance; def: ItemDef },
  ): number {
    let cmp = 0;
    if (this.sortMode === "name") {
      cmp = a.def.name.localeCompare(b.def.name);
    } else if (this.sortMode === "amount") {
      cmp = a.inst.amount - b.inst.amount || a.def.name.localeCompare(b.def.name);
    } else {
      cmp = a.def.category.localeCompare(b.def.category) || a.def.name.localeCompare(b.def.name);
    }
    return this.sortAsc ? cmp : -cmp;
  }
}
