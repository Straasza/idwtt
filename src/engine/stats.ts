import type { EventBus } from "./events.ts";
import { ModifierPipeline } from "./modifiers.ts";
import type { Rng } from "./rng.ts";
import type {
  EngineRules,
  EquipSlot,
  GameEvents,
  InventoryItemInstance,
  ItemDef,
  Modifier,
  PlayerState,
} from "./types.ts";

export interface StatRecalcInputs {
  player: PlayerState;
  modifiers: Modifier[];
  getEquippedItem: (slot: EquipSlot) => { instance: InventoryItemInstance; def: ItemDef } | null;
}

/**
 * Computes derived player stats, handles HP/Energy bounds, EXP gain, and leveling.
 */
export class StatsSystem {
  readonly pipeline = new ModifierPipeline();

  constructor(
    private readonly rules: EngineRules,
    private readonly events: EventBus<GameEvents>,
    private readonly rng: Rng,
  ) {}

  recalculate(inputs: StatRecalcInputs): void {
    const { player, modifiers, getEquippedItem } = inputs;
    this.pipeline.clear();
    this.pipeline.addAll(modifiers);

    let weaponStr = 0;
    let weaponInt = 0;
    let equipAgl = 0;
    let equipSpd = 0;
    let equipCrit = 0;

    const weapon = getEquippedItem("weapon");
    if (weapon?.def.stats) {
      weaponStr += weapon.def.stats.str ?? 0;
      weaponInt += weapon.def.stats.int ?? 0;
    }

    for (const slot of Object.keys(player.equipment) as EquipSlot[]) {
      const equipped = getEquippedItem(slot);
      if (!equipped?.def.stats) continue;
      if (slot !== "weapon") {
        weaponInt += equipped.def.stats.int ?? 0;
      }
      equipAgl += equipped.def.stats.agl ?? 0;
      equipSpd += equipped.def.stats.spd ?? 0;
      equipCrit += equipped.def.stats.critChance ?? 0;
    }

    const str = Math.max(0.1, this.pipeline.apply("str", player.base.str));
    const agl = Math.max(0.1, this.pipeline.apply("agl", player.base.agl));
    const int = Math.max(0.1, this.pipeline.apply("int", player.base.int));
    const spd = Math.max(0.1, this.pipeline.apply("spd", player.base.spd) + equipSpd);
    const hpMax = Math.max(1, Math.ceil(this.pipeline.apply("hpMax", player.base.hpMax)));
    const energyMax = Math.max(1, Math.ceil(this.pipeline.apply("energyMax", player.base.energyMax)));

    const energyDrainPerTick = Math.max(
      0,
      this.pipeline.apply("energyDrain", this.rules.baseEnergyDrainPerTick),
    );
    const energyFloorBonus = Math.max(0, this.pipeline.apply("energyFloorBonus", 0));
    const energyEfficiencyBonus = this.pipeline.apply("energyEfficiencyBonus", 0);

    const efficiency = this.rules.computeEfficiency(
      player.energy,
      energyMax,
      energyFloorBonus,
      energyEfficiencyBonus,
    );

    const expGainMult = Math.max(0.1, this.pipeline.apply("expGain", 1));
    const luck = Math.max(0, this.pipeline.apply("luck", player.baseLuck));
    const critChance = Math.max(0, this.pipeline.apply("critChance", player.baseCritChance + equipCrit));
    const critPower = Math.max(0.5, this.pipeline.apply("critPower", 1));
    const dodgeChance = Math.max(0, Math.min(0.85, this.pipeline.apply("dodgeChance", 0)));
    const damageDealtMult = Math.max(0.1, this.pipeline.apply("damageDealt", 1));
    const damageTakenMult = Math.max(0.05, this.pipeline.apply("damageTaken", 1));
    const hitBonus = this.pipeline.apply("hitChance", 0);
    const unarmedPower = Math.max(0, this.pipeline.apply("unarmedPower", 0));

    player.derived = {
      str,
      agl,
      int,
      spd,
      hpMax,
      energyMax,
      weaponStr,
      weaponInt,
      equipAgl,
      critChance,
      critPower,
      dodgeChance,
      energyDrainPerTick,
      efficiency,
      expGainMult,
      luck,
      powerRank: 1,
      damageDealtMult,
      damageTakenMult,
      hitBonus,
      unarmedPower,
    };

    player.derived.powerRank = this.rules.computePowerRank(player);
    player.expToNext = this.rules.playerExpForNextLevel(player.level);

    if (player.hp > player.derived.hpMax) player.hp = player.derived.hpMax;
    if (player.energy > player.derived.energyMax) player.energy = player.derived.energyMax;
  }

  /**
   * Proto23-faithful EXP formula: scaled by expGainMult and efficiency, minus mild level drag.
   * Returns total levels gained.
   */
  grantExp(
    player: PlayerState,
    amount: number,
    raw: boolean,
    recalc: () => void,
    log: (text: string, tone: "exp" | "system") => void,
  ): number {
    if (amount <= 0) return 0;
    const scaled = raw
      ? Math.max(1, Math.round(amount))
      : Math.max(
          1,
          Math.round(amount * player.derived.expGainMult * (0.4 + player.derived.efficiency * 0.6)) -
            (player.level - 1),
        );

    player.statsCounters.totalExpEarned += scaled;
    if (!raw) {
      log(`EXP: +${scaled}`, "exp");
    }

    let remaining = player.exp + scaled;
    let levelsGained = 0;
    while (remaining >= player.expToNext) {
      remaining -= player.expToNext;
      this.levelUpOnce(player, log);
      levelsGained++;
    }
    player.exp = remaining;
    if (levelsGained > 0) {
      recalc();
    }
    return levelsGained;
  }

  private levelUpOnce(player: PlayerState, log: (text: string, tone: "system") => void): void {
    player.level += 1;
    const gp = player.growthPotential;
    const strGain = this.rng.float(gp.str, 2 * gp.str);
    const aglGain = this.rng.float(gp.agl, 2 * gp.agl);
    const intGain = this.rng.float(gp.int, 2 * gp.int);
    const hpLow = 1.4 * Math.log(player.level) * gp.hp;
    const hpHigh = 1.8 * player.level * gp.hp;
    const hpGain = Math.max(1, Math.round(this.rng.float(hpLow, Math.max(hpLow + 1, hpHigh))));

    player.base.str += strGain;
    player.base.agl += aglGain;
    player.base.int += intGain;
    player.base.hpMax += hpGain;
    player.hp += hpGain;
    player.expToNext = this.rules.playerExpForNextLevel(player.level);

    log(
      `Leveled Up! Level ${player.level} (STR +${Math.round(strGain)}, AGL +${Math.round(aglGain)}, INT +${Math.round(intGain)}, HP +${hpGain})`,
      "system",
    );
    this.events.emit("playerLeveledUp", { level: player.level });
  }
}
