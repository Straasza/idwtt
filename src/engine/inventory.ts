import type { EventBus } from "./events.ts";
import type { Registry } from "./registry.ts";
import type {
  EngineContext,
  EquipSlot,
  GameEvents,
  InventoryItemInstance,
  ItemDef,
  Modifier,
  PlayerState,
} from "./types.ts";

/**
 * Manages player inventory items, stack counts, unique equipment instances,
 * durability, and equipping/unequipping across slots.
 */
export class InventorySystem {
  readonly items: InventoryItemInstance[] = [];
  private uidCounter = 1;

  constructor(
    private readonly itemRegistry: Registry<ItemDef>,
    private readonly events: EventBus<GameEvents>,
  ) {}

  reset(): void {
    this.items.length = 0;
    this.uidCounter = 1;
  }

  load(saved: InventoryItemInstance[]): void {
    this.items.length = 0;
    let maxNum = 0;
    for (const entry of saved) {
      if (!this.itemRegistry.has(entry.itemId)) continue;
      this.items.push({ ...entry });
      const match = /^itm_(\d+)$/.exec(entry.uid);
      if (match) {
        maxNum = Math.max(maxNum, Number(match[1]));
      }
    }
    this.uidCounter = maxNum + 1;
  }

  private nextUid(): string {
    return `itm_${this.uidCounter++}`;
  }

  getByUid(uid: string): InventoryItemInstance | undefined {
    return this.items.find((i) => i.uid === uid);
  }

  getDef(itemId: string): ItemDef | undefined {
    return this.itemRegistry.get(itemId);
  }

  countItem(itemId: string): number {
    let total = 0;
    for (const inst of this.items) {
      if (inst.itemId === itemId) total += inst.amount;
    }
    return total;
  }

  isEquipped(player: PlayerState, uid: string): EquipSlot | null {
    for (const [slot, equippedUid] of Object.entries(player.equipment) as Array<[EquipSlot, string | null]>) {
      if (equippedUid === uid) return slot;
    }
    return null;
  }

  getEquipped(player: PlayerState, slot: EquipSlot): { instance: InventoryItemInstance; def: ItemDef } | null {
    const uid = player.equipment[slot];
    if (!uid) return null;
    const instance = this.getByUid(uid);
    if (!instance) return null;
    const def = this.itemRegistry.get(instance.itemId);
    if (!def) return null;
    return { instance, def };
  }

  add(itemId: string, amount = 1, ctx: EngineContext): InventoryItemInstance | null {
    if (amount <= 0) return null;
    const def = this.itemRegistry.get(itemId);
    if (!def) return null;

    if (def.stackable) {
      const existing = this.items.find((i) => i.itemId === itemId);
      if (existing) {
        existing.amount += amount;
        this.events.emit("itemAdded", { itemId, amount });
        return existing;
      }
      const created: InventoryItemInstance = {
        uid: this.nextUid(),
        itemId,
        amount,
      };
      this.items.push(created);
      this.events.emit("itemAdded", { itemId, amount });
      return created;
    }

    let lastCreated: InventoryItemInstance | null = null;
    for (let i = 0; i < amount; i++) {
      const maxDur = def.maxDurability;
      const created: InventoryItemInstance = {
        uid: this.nextUid(),
        itemId,
        amount: 1,
        ...(maxDur !== undefined ? { durability: maxDur, maxDurability: maxDur } : {}),
      };
      this.items.push(created);
      lastCreated = created;
    }
    this.events.emit("itemAdded", { itemId, amount });
    void ctx;
    return lastCreated;
  }

  remove(uidOrItemId: string, amount = 1, player: PlayerState, ctx: EngineContext): boolean {
    if (amount <= 0) return false;

    const byUidIdx = this.items.findIndex((i) => i.uid === uidOrItemId);
    if (byUidIdx !== -1) {
      const inst = this.items[byUidIdx]!;
      const eqSlot = this.isEquipped(player, inst.uid);
      if (inst.amount > amount) {
        inst.amount -= amount;
      } else {
        if (eqSlot) {
          player.equipment[eqSlot] = null;
          ctx.recalcStats();
        }
        this.items.splice(byUidIdx, 1);
      }
      return true;
    }

    if (this.countItem(uidOrItemId) < amount) return false;
    let remaining = amount;
    for (let i = this.items.length - 1; i >= 0 && remaining > 0; i--) {
      const inst = this.items[i]!;
      if (inst.itemId !== uidOrItemId) continue;
      if (inst.amount > remaining) {
        inst.amount -= remaining;
        remaining = 0;
      } else {
        remaining -= inst.amount;
        const eqSlot = this.isEquipped(player, inst.uid);
        if (eqSlot) {
          player.equipment[eqSlot] = null;
        }
        this.items.splice(i, 1);
      }
    }
    ctx.recalcStats();
    return true;
  }

  equip(uid: string, player: PlayerState, ctx: EngineContext, preferredSlot?: EquipSlot): boolean {
    const inst = this.getByUid(uid);
    if (!inst) return false;
    const def = this.itemRegistry.get(inst.itemId);
    if (!def || !def.equipSlot) return false;

    let targetSlot: EquipSlot = preferredSlot ?? def.equipSlot;
    // Allow accessories to automatically choose an unlocked accessory slot if preferred isn't passed.
    if (def.category === "accessory" && !preferredSlot) {
      const accSlots: EquipSlot[] = ["accessory1", "accessory2", "accessory3"];
      const openSlot = accSlots.find((s) => player.unlockedSlots[s] && player.equipment[s] === null);
      targetSlot = openSlot ?? "accessory1";
    }

    if (!player.unlockedSlots[targetSlot]) {
      ctx.log(`Equipment slot "${targetSlot}" is locked.`, "warning");
      return false;
    }

    // Unequip from any previous slot if moving the same item.
    const alreadyIn = this.isEquipped(player, uid);
    if (alreadyIn) {
      player.equipment[alreadyIn] = null;
    }

    player.equipment[targetSlot] = uid;
    ctx.recalcStats();
    ctx.log(`Equipped ${def.name}.`, "info");
    this.events.emit("itemEquipped", { itemId: def.id, slot: targetSlot });
    return true;
  }

  unequip(slot: EquipSlot, player: PlayerState, ctx: EngineContext): boolean {
    const uid = player.equipment[slot];
    if (!uid) return false;
    const inst = this.getByUid(uid);
    const def = inst ? this.itemRegistry.get(inst.itemId) : undefined;
    player.equipment[slot] = null;
    ctx.recalcStats();
    if (def) {
      ctx.log(`Unequipped ${def.name}.`, "info");
    }
    return true;
  }

  use(uid: string, player: PlayerState, ctx: EngineContext): boolean {
    const inst = this.getByUid(uid);
    if (!inst) return false;
    const def = this.itemRegistry.get(inst.itemId);
    if (!def) return false;

    if (def.equipSlot) {
      const currentSlot = this.isEquipped(player, uid);
      return currentSlot ? this.unequip(currentSlot, player, ctx) : this.equip(uid, player, ctx);
    }

    if (def.category !== "consumable" && !def.onUse) {
      return false;
    }

    let consumed = false;
    if (def.restoreHp && def.restoreHp > 0) {
      const healed = ctx.heal(def.restoreHp);
      ctx.log(`Used ${def.name}: restored ${Math.round(healed)} HP.`, "info");
      consumed = true;
    }
    if (def.restoreEnergy && def.restoreEnergy > 0) {
      const restored = ctx.restoreEnergy(def.restoreEnergy);
      ctx.log(`Used ${def.name}: restored ${Math.round(restored)} Energy.`, "info");
      consumed = true;
    }
    if (def.applyEffect) {
      ctx.applyEffect(
        def.applyEffect.effectId,
        def.applyEffect.duration,
        def.applyEffect.magnitude ?? 1,
      );
      consumed = true;
    }
    if (def.onUse) {
      const result = def.onUse(ctx, inst);
      if (result !== false) consumed = true;
    }

    if (consumed) {
      player.statsCounters.itemsUsed += 1;
      this.remove(inst.uid, 1, player, ctx);
      this.events.emit("itemUsed", { itemId: def.id, category: def.category });
    }
    return consumed;
  }

  collectEquippedModifiers(player: PlayerState): Modifier[] {
    const mods: Modifier[] = [];
    for (const slot of Object.keys(player.equipment) as EquipSlot[]) {
      const equipped = this.getEquipped(player, slot);
      if (!equipped?.def.modifiers) continue;
      for (const m of equipped.def.modifiers) {
        mods.push({ ...m, source: m.source ?? `equip:${slot}:${equipped.def.id}` });
      }
    }
    return mods;
  }
}
