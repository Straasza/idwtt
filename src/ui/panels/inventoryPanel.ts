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

  constructor(
    private readonly root: HTMLElement,
    private readonly engine: GameEngine,
    private readonly tooltip: TooltipController,
  ) {}

  render(): void {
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

    // Filtered + sorted items
    const list = document.createElement("div");
    list.className = "inv-list";

    const entries = this.engine.inventory
      .map((inst) => ({ inst, def: this.engine.content.items.get(inst.itemId) }))
      .filter((x): x is { inst: InventoryItemInstance; def: ItemDef } => Boolean(x.def))
      .filter(({ def }) => this.matchesFilter(def))
      .sort((a, b) => this.compareEntries(a, b));

    if (entries.length === 0) {
      const empty = document.createElement("div");
      empty.className = "muted";
      empty.style.padding = "12px";
      empty.style.textAlign = "center";
      empty.textContent = "Inventory empty in this category.";
      list.appendChild(empty);
    } else {
      for (const { inst, def } of entries) {
        const eqSlot = this.engine.inventorySystem.isEquipped(this.engine.player, inst.uid);
        const row = document.createElement("div");
        row.className = "inv-item";

        const label = document.createElement("span");
        const qtyStr = def.stackable ? ` ×${inst.amount}` : "";
        const eqBadge = eqSlot ? ` <span class="badge badge-active">E</span>` : "";
        label.innerHTML = `${escapeHtml(def.name)}${escapeHtml(qtyStr)}${eqBadge}`;

        row.addEventListener("click", () => {
          this.engine.useItem(inst.uid);
        });

        const actions = document.createElement("span");
        actions.className = "inv-item-actions";

        if (def.equipSlot || def.category === "consumable" || def.onUse) {
          const useBtn = document.createElement("button");
          useBtn.className = "mini-btn";
          useBtn.textContent = def.equipSlot ? (eqSlot ? "Uneq" : "Equip") : "Use";
          useBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            this.engine.useItem(inst.uid);
          });
          actions.appendChild(useBtn);
        }

        const dropBtn = document.createElement("button");
        dropBtn.className = "mini-btn";
        dropBtn.style.color = "#ff8585";
        dropBtn.textContent = "×";
        dropBtn.title = "Discard 1";
        dropBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          this.engine.removeItem(inst.uid, 1);
        });
        actions.appendChild(dropBtn);

        row.append(label, actions);
        this.tooltip.attach(row, () => {
          const hints: string[] = [`Category: ${def.category}`];
          if (inst.durability !== undefined && inst.maxDurability) {
            hints.push(`Durability: ${inst.durability.toFixed(1)}/${inst.maxDurability}`);
          }
          if (def.stats) {
            const parts = Object.entries(def.stats).map(([k, v]) => `${k.toUpperCase()} ${v > 0 ? "+" : ""}${v}`);
            if (parts.length) hints.push(parts.join(", "));
          }
          return {
            title: def.name,
            body: def.description,
            footer: hints.join(" · "),
          };
        });
        list.appendChild(row);
      }
    }
    this.root.appendChild(list);

    // Bottom sort buttons + currency coins
    const footer = document.createElement("div");
    footer.className = "inv-footer";

    const sortGroup = document.createElement("div");
    const sortDefs: Array<[SortMode, string]> = [
      ["name", "A-Z"],
      ["amount", "1-9"],
      ["category", "TYPE"],
    ];
    for (const [mode, lbl] of sortDefs) {
      const btn = document.createElement("button");
      btn.className = "mini-btn";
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
      `<span class="coin-gold">●${coins.gold}</span>` +
      `<span class="coin-silver">●${coins.silver}</span>` +
      `<span class="coin-copper">●${coins.copper}</span>`;

    footer.append(sortGroup, coinBox);
    this.root.appendChild(footer);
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
