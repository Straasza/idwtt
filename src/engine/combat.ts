import type { EventBus } from "./events.ts";
import type { InventorySystem } from "./inventory.ts";
import type { Registry } from "./registry.ts";
import type { Rng } from "./rng.ts";
import {
  ARMOR_TARGET_SLOTS,
  type AreaDef,
  type CombatState,
  type DamageClass,
  type ElementType,
  type EnemyDef,
  type EnemyInstance,
  type EngineContext,
  type EngineRules,
  type EquipSlot,
  type GameEvents,
  type PlayerState,
  type WeaponType,
} from "./types.ts";

/**
 * Proto23-faithful combat system with zero hardcoded skill/item IDs.
 *
 * Preserved mechanics:
 * - Speed differential accumulator & multihit when `speedAccumulator / slower.spd >= 2`
 * - Agility + speed + efficiency hit chance calculation
 * - Random body-part armor targeting (head, body, leftArm, rightArm, legs)
 * - Physical (STR) vs Magic (INT) formulas with elemental & class affinities
 * - Durability scaling & wear on weapons, armor, and shields
 * - Critical hit chance (with luck + energy influence) & crit damage variance
 * - Area encounter countdown (finite or infinite `-1`) + Pause-after-current / Resume
 * - Death recovery to `rules.respawnSceneId`
 */
export class CombatSystem {
  readonly state: CombatState = {
    active: false,
    pausedAfterCurrent: false,
    areaId: null,
    remainingEncounters: 0,
    enemy: null,
    speedAccumulator: 0,
    pendingEnemyCounter: false,
  };

  constructor(
    private readonly areaRegistry: Registry<AreaDef>,
    private readonly enemyRegistry: Registry<EnemyDef>,
    private readonly inventory: InventorySystem,
    private readonly rules: EngineRules,
    private readonly events: EventBus<GameEvents>,
    private readonly rng: Rng,
  ) {}

  reset(): void {
    this.state.active = false;
    this.state.pausedAfterCurrent = false;
    this.state.areaId = null;
    this.state.remainingEncounters = 0;
    this.state.enemy = null;
    this.state.speedAccumulator = 0;
    this.state.pendingEnemyCounter = false;
  }

  enterArea(areaId: string, ctx: EngineContext): boolean {
    const area = this.areaRegistry.get(areaId);
    if (!area || area.enemies.length === 0) return false;

    this.state.areaId = area.id;
    this.state.remainingEncounters = area.size;
    this.state.pausedAfterCurrent = false;
    this.state.speedAccumulator = 0;
    this.state.active = true;
    this.spawnNextEnemy(area, ctx);
    ctx.log(`Entered combat area: ${area.name}.`, "combat", true);
    return true;
  }

  retreat(ctx: EngineContext): void {
    const area = this.state.areaId ? this.areaRegistry.get(this.state.areaId) : undefined;
    this.reset();
    ctx.log("Retreated from combat.", "warning");
    if (area) {
      ctx.moveToScene(area.returnSceneId);
    }
  }

  togglePauseAfterCurrent(): boolean {
    this.state.pausedAfterCurrent = !this.state.pausedAfterCurrent;
    return this.state.pausedAfterCurrent;
  }

  resume(ctx: EngineContext): boolean {
    if (!this.state.areaId) return false;
    if (!ctx.player.alive) return false;
    this.state.pausedAfterCurrent = false;
    if (!this.state.enemy || !this.state.enemy.alive) {
      const area = this.areaRegistry.get(this.state.areaId);
      if (area) this.spawnNextEnemy(area, ctx);
    }
    this.state.active = true;
    return true;
  }

  /** Preview current player-to-enemy and enemy-to-player hit probabilities (0..100). */
  getHitChances(player: PlayerState, enemy: EnemyInstance | null): { playerHit: number; enemyHit: number } {
    if (!enemy) return { playerHit: 0, enemyHit: 0 };
    return {
      playerHit: clamp(this.calcPlayerHitChance(player, enemy), 0, 100),
      enemyHit: clamp(this.calcEnemyHitChance(player, enemy), 0, 100),
    };
  }

  /** Execute one full combat round (faster combatant acts first, slower counters). */
  stepRound(player: PlayerState, ctx: EngineContext): void {
    if (!this.state.active || !this.state.enemy) return;
    const enemy = this.state.enemy;
    if (!player.alive || !enemy.alive) return;

    ctx.recalcStats();

    const pSpd = Math.max(0.1, player.derived.spd);
    const eSpd = Math.max(0.1, enemy.spd);
    this.state.speedAccumulator += Math.abs(pSpd - eSpd);

    const playerFaster = pSpd >= eSpd;
    const slowerSpd = playerFaster ? eSpd : pSpd;

    const hitsToExecute =
      this.state.speedAccumulator / slowerSpd >= 2
        ? Math.ceil(this.state.speedAccumulator / slowerSpd)
        : 1;

    if (hitsToExecute > 1) {
      this.state.speedAccumulator = this.state.speedAccumulator % slowerSpd;
    }

    // Faster side attacks (single or multihit).
    let totalDamage = 0;
    let landedHits = 0;
    for (let i = 0; i < hitsToExecute; i++) {
      const result = playerFaster
        ? this.performPlayerAttack(player, enemy, ctx, hitsToExecute > 1)
        : this.performEnemyAttack(enemy, player, ctx, hitsToExecute > 1);
      if (result.hit) {
        landedHits++;
        totalDamage += result.damage;
      }
      if (!player.alive || !enemy.alive) break;
    }

    if (hitsToExecute > 1) {
      const attackerName = playerFaster ? player.name : enemy.name;
      if (landedHits > 0) {
        ctx.log(
          `${attackerName} landed ${landedHits}x combo for ${totalDamage} damage!`,
          playerFaster ? "playerHit" : "enemyHit",
          true,
        );
      } else {
        ctx.log(`${attackerName} missed all ${hitsToExecute} strikes.`, "miss", true);
      }
    }

    // Slower side counter-attacks if both survived.
    if (player.alive && enemy.alive && this.state.active) {
      if (playerFaster) {
        this.performEnemyAttack(enemy, player, ctx, false);
      } else {
        this.performPlayerAttack(player, enemy, ctx, false);
      }
    }

    ctx.recalcStats();
  }

  private calcPlayerHitChance(player: PlayerState, enemy: EnemyInstance): number {
    const d = player.derived;
    const denom = Math.max(0.5, Math.max(0, enemy.spd) + enemy.agl + enemy.eva);
    return (((d.agl + d.equipAgl / 2) * d.efficiency) / denom) * 130 + 5 + d.hitBonus;
  }

  private calcEnemyHitChance(player: PlayerState, enemy: EnemyInstance): number {
    const d = player.derived;
    const denom = Math.max(0.5, (Math.max(0, d.spd) + d.agl + d.equipAgl / 2) * d.efficiency);
    return (enemy.agl / denom) * 100 + 10;
  }

  private performPlayerAttack(
    player: PlayerState,
    enemy: EnemyInstance,
    ctx: EngineContext,
    suppressPerHitLog: boolean,
  ): { hit: boolean; damage: number } {
    const weapon = this.inventory.getEquipped(player, "weapon");
    const weaponType: WeaponType = weapon?.def.weaponType ?? "unarmed";
    const attackStat = weapon?.def.attackStat ?? "physical";
    const element: ElementType = weapon?.def.element ?? "none";
    const damageClass: DamageClass = weapon?.def.damageClass ?? "blunt";

    const hitChance = this.calcPlayerHitChance(player, enemy);
    const didHit = this.rng.float(0, 100) < hitChance;

    if (!didHit) {
      player.statsCounters.misses += 1;
      if (!suppressPerHitLog) {
        ctx.log(`${player.name} missed ${enemy.name}.`, "miss", true);
      }
      this.events.emit("attack", {
        attacker: "player",
        hit: false,
        damage: 0,
        crit: false,
        weaponType,
        attackStat,
        element,
        damageClass,
        enemyDefId: enemy.defId,
        enemyRank: enemy.rank,
      });
      return { hit: false, damage: 0 };
    }

    const d = player.derived;
    const durRatio =
      weapon && weapon.instance.maxDurability && weapon.instance.durability !== undefined
        ? Math.max(0, weapon.instance.durability / weapon.instance.maxDurability)
        : 1;

    const baseOffense =
      attackStat === "magic"
        ? d.int * d.efficiency + d.weaponInt * (durRatio * 0.9 + 0.1)
        : d.str * d.efficiency +
          (weapon ? d.weaponStr * (durRatio * 0.9 + 0.1) : d.unarmedPower);

    const wElAff = weapon?.def.affinities?.elements?.[element] ?? 0;
    const wClsAff = weapon?.def.affinities?.classes?.[damageClass] ?? 0;
    const offMult = (100 + wElAff * 10 + wClsAff * 10) / 100;

    const defBase = attackStat === "magic" ? enemy.int : enemy.str;
    const eElAff = enemy.affinities.elements?.[element] ?? 0;
    const eClsAff = enemy.affinities.classes?.[damageClass] ?? 0;
    const defTotal = defBase * ((100 + eElAff * 5 + eClsAff * 5) / 100);

    let dmg = baseOffense * offMult - defTotal + 1;

    // Critical hit calculation (Proto23-style energy/luck influence).
    const energyRatio = d.energyMax > 0 ? player.energy / d.energyMax : 0;
    const luckScale = d.luck / 25 + 1;
    const effectiveCritChance = Math.max(
      0,
      d.critChance * (2 - energyRatio * 2 + 1) * luckScale * 0.5,
    );
    const isCrit = this.rng.chance(effectiveCritChance);

    if (isCrit) {
      player.statsCounters.crits += 1;
      const basePos = Math.max(0, dmg);
      const critBonus = basePos * this.rng.float(1.9 * d.critPower, 2.1 * d.critPower) * 0.5;
      dmg = basePos + critBonus;
    }

    const finalDamage = Math.max(
      isCrit ? this.rng.int(1, 5) : 0,
      Math.ceil(Math.max(0, dmg) * d.damageDealtMult * this.rng.float(0.9, 1.1)),
    );

    enemy.hp = Math.max(0, enemy.hp - finalDamage);
    player.statsCounters.hits += 1;
    player.statsCounters.damageDealt += finalDamage;

    // Wear weapon durability gently.
    if (weapon && weapon.instance.durability !== undefined) {
      weapon.instance.durability = Math.max(0, weapon.instance.durability - 0.008);
    }

    if (!suppressPerHitLog) {
      ctx.log(
        isCrit
          ? `CRITICAL! ${player.name} hit ${enemy.name} for ${finalDamage} damage!`
          : `${player.name} hit ${enemy.name} for ${finalDamage} damage.`,
        isCrit ? "crit" : "playerHit",
        true,
      );
    }

    this.events.emit("attack", {
      attacker: "player",
      hit: true,
      damage: finalDamage,
      crit: isCrit,
      weaponType,
      attackStat,
      element,
      damageClass,
      enemyDefId: enemy.defId,
      enemyRank: enemy.rank,
    });

    if (enemy.hp <= 0 && enemy.alive) {
      this.handleEnemyDefeated(enemy, player, ctx);
    }

    return { hit: true, damage: finalDamage };
  }

  private performEnemyAttack(
    enemy: EnemyInstance,
    player: PlayerState,
    ctx: EngineContext,
    suppressPerHitLog: boolean,
  ): { hit: boolean; damage: number } {
    const targetSlot: EquipSlot = this.rng.pick(ARMOR_TARGET_SLOTS);
    const hitChance = this.calcEnemyHitChance(player, enemy);
    const didHit = this.rng.float(0, 100) < hitChance;

    // Additional flat dodge chance from skills/effects.
    if (!didHit || this.rng.chance(player.derived.dodgeChance)) {
      player.statsCounters.dodges += 1;
      if (!suppressPerHitLog) {
        ctx.log(`${enemy.name} missed ${player.name}.`, "miss", true);
      }
      this.events.emit("playerDodged", { enemyDefId: enemy.defId, enemyRank: enemy.rank });
      this.events.emit("attack", {
        attacker: "enemy",
        hit: false,
        damage: 0,
        crit: false,
        weaponType: "unarmed",
        attackStat: enemy.attackStat,
        element: enemy.element,
        damageClass: enemy.damageClass,
        enemyDefId: enemy.defId,
        enemyRank: enemy.rank,
        targetSlot,
      });
      return { hit: false, damage: 0 };
    }

    const d = player.derived;
    const armor = this.inventory.getEquipped(player, targetSlot);
    const shield = this.inventory.getEquipped(player, "shield");

    const armorDur =
      armor && armor.instance.maxDurability && armor.instance.durability !== undefined
        ? Math.max(0, armor.instance.durability / armor.instance.maxDurability)
        : 1;
    const shieldDur =
      shield && shield.instance.maxDurability && shield.instance.durability !== undefined
        ? Math.max(0, shield.instance.durability / shield.instance.maxDurability)
        : 1;

    const atkStat = enemy.attackStat === "magic" ? enemy.int : enemy.str;
    const playerDefStat = enemy.attackStat === "magic" ? d.int : d.str;
    const armorDef = (armor?.def.stats?.defense ?? 0) * (armorDur * 0.85 + 0.15);
    const shieldDef = ((shield?.def.stats?.defense ?? 0) * (shieldDur * 0.6 + 0.4)) / 2;

    const armorElAff = armor?.def.affinities?.elements?.[enemy.element] ?? 0;
    const armorClsAff = armor?.def.affinities?.classes?.[enemy.damageClass] ?? 0;

    const totalMitigation =
      (playerDefStat * d.efficiency + armorDef) * ((100 + armorElAff * 5 + armorClsAff * 5) / 100) +
      shieldDef;

    let dmg = atkStat - totalMitigation;
    const isCrit = this.rng.chance(enemy.critChance);
    if (isCrit) {
      dmg = Math.max(0, dmg) * this.rng.float(1.8, 2.0);
    }

    const finalDamage = Math.max(
      isCrit ? 1 : 0,
      Math.ceil(Math.max(0, dmg) * d.damageTakenMult * this.rng.float(0.9, 1.1)),
    );

    player.hp = Math.max(0, player.hp - finalDamage);
    player.statsCounters.damageTaken += finalDamage;

    if (armor && armor.instance.durability !== undefined) {
      armor.instance.durability = Math.max(0, armor.instance.durability - 0.008);
    }
    if (shield && shield.instance.durability !== undefined) {
      shield.instance.durability = Math.max(0, shield.instance.durability - 0.008);
    }

    if (!suppressPerHitLog) {
      ctx.log(
        isCrit
          ? `CRIT! ${enemy.name} struck your ${targetSlot} for ${finalDamage} damage!`
          : `${enemy.name} hit your ${targetSlot} for ${finalDamage} damage.`,
        isCrit ? "crit" : "enemyHit",
        true,
      );
    }

    this.events.emit("attack", {
      attacker: "enemy",
      hit: true,
      damage: finalDamage,
      crit: isCrit,
      weaponType: "unarmed",
      attackStat: enemy.attackStat,
      element: enemy.element,
      damageClass: enemy.damageClass,
      enemyDefId: enemy.defId,
      enemyRank: enemy.rank,
      targetSlot,
      unarmoredHit: !armor,
    });

    if (player.hp <= 0 && player.alive) {
      this.handlePlayerDeath(enemy, player, ctx);
    }

    return { hit: true, damage: finalDamage };
  }

  private handleEnemyDefeated(enemy: EnemyInstance, player: PlayerState, ctx: EngineContext): void {
    enemy.alive = false;
    player.statsCounters.kills += 1;
    player.statsCounters.killsByEnemy[enemy.defId] =
      (player.statsCounters.killsByEnemy[enemy.defId] ?? 0) + 1;

    ctx.log(`${enemy.name} was defeated!`, "combat", true);
    ctx.giveExp(enemy.expReward, false);

    // Wealth & Loot rolls
    const def = this.enemyRegistry.get(enemy.defId);
    if (def) {
      if (def.wealthMax && def.wealthMax > 0) {
        const coins = this.rng.int(def.wealthMin ?? 0, def.wealthMax);
        if (coins > 0) ctx.giveWealth(coins);
      }
      this.rollDrops(def.drops, player, ctx);
    }

    const area = this.state.areaId ? this.areaRegistry.get(this.state.areaId) : undefined;
    if (area?.areaDrops) {
      this.rollDrops(area.areaDrops, player, ctx);
    }

    this.events.emit("enemyKilled", {
      enemyDefId: enemy.defId,
      enemyRank: enemy.rank,
      areaId: this.state.areaId,
    });

    // Advance area progress or pause/clear.
    if (this.state.remainingEncounters > 0) {
      this.state.remainingEncounters -= 1;
    }

    if (this.state.remainingEncounters === 0 && area && area.size >= 0) {
      ctx.log(`Area cleared: ${area.name}!`, "quest");
      const clearedAreaId = area.id;
      const returnSceneId = area.returnSceneId;
      this.reset();
      area.onClear?.(ctx);
      this.events.emit("areaCleared", { areaId: clearedAreaId });
      ctx.moveToScene(returnSceneId);
      return;
    }

    if (this.state.pausedAfterCurrent) {
      this.state.active = false;
      ctx.log("Battle paused after victory.", "info");
      return;
    }

    if (area) {
      this.spawnNextEnemy(area, ctx);
    }
  }

  private handlePlayerDeath(killer: EnemyInstance, player: PlayerState, ctx: EngineContext): void {
    player.alive = false;
    player.hp = 1;
    player.energy = Math.max(0, player.energy * 0.55);
    player.statsCounters.deaths += 1;

    this.reset();
    ctx.log(`You were knocked out by ${killer.name} and dragged yourself back to safety.`, "warning");

    this.events.emit("playerDied", { killerDefId: killer.defId, killerRank: killer.rank });

    // Recover consciousness at respawn scene.
    player.alive = true;
    ctx.moveToScene(this.rules.respawnSceneId);
  }

  private spawnNextEnemy(area: AreaDef, ctx: EngineContext): void {
    const picked = this.rng.pickWeighted(area.enemies);
    const def = this.enemyRegistry.require(picked.enemyId);
    this.state.speedAccumulator = 0;
    this.state.enemy = {
      defId: def.id,
      name: def.name,
      description: def.description,
      rank: def.rank,
      level: def.level,
      expReward: def.expReward,
      hp: def.stats.hpMax,
      hpMax: def.stats.hpMax,
      str: def.stats.str,
      agl: def.stats.agl,
      int: def.stats.int,
      spd: def.stats.spd,
      eva: def.stats.eva ?? 0,
      critChance: def.stats.critChance ?? 0.01,
      attackStat: def.attackStat ?? "physical",
      damageClass: def.damageClass ?? "blunt",
      element: def.element ?? "none",
      affinities: def.affinities ?? {},
      alive: true,
      effects: [],
    };
    void ctx;
  }

  private rollDrops(drops: EnemyDef["drops"], player: PlayerState, ctx: EngineContext): void {
    const luckMult = 1 + player.derived.luck / 100;
    for (const drop of drops) {
      if (drop.condition && !drop.condition(ctx)) continue;
      if (this.rng.chance(drop.chance * luckMult)) {
        const qty = drop.max ? this.rng.int(drop.min ?? 1, drop.max) : (drop.min ?? 1);
        const added = ctx.giveItem(drop.itemId, qty);
        if (added) {
          const itemDef = this.inventory.getDef(drop.itemId);
          ctx.log(`Loot: ${itemDef?.name ?? drop.itemId} ×${qty}`, "loot");
        }
      }
    }
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
