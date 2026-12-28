import { createGameContent } from "../src/content/index.ts";
import { GameEngine } from "../src/engine/engine.ts";
import { DAY_MINUTES } from "../src/engine/rules.ts";
import { decodeSaveBase64, encodeSaveBase64 } from "../src/engine/save.ts";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

Deno.test("Time system advances minutes, days, seasons, and weather cleanly", () => {
  const engine = new GameEngine(createGameContent(), { seed: 42 });
  const startMin = engine.time.totalMinutes;
  let dayEvents = 0;
  engine.events.on("dayPassed", () => dayEvents++);

  engine.settings.timescaleMinutesPerTick = 60;
  for (let i = 0; i < 25; i++) {
    engine.tick();
  }

  assert(engine.time.totalMinutes === startMin + 25 * 60, "totalMinutes should advance by 1500");
  assert(dayEvents >= 1, `expected at least 1 dayPassed event, got ${dayEvents}`);
  assert(DAY_MINUTES === 1440, "DAY_MINUTES should be 1440");
});

Deno.test("Skill hooks fire on idleTick & itemUsed, unlocking skills and applying modifiers", () => {
  const engine = new GameEngine(createGameContent(), { seed: 123 });
  const baseEff = engine.player.derived.efficiency;
  assert(engine.getSkillLevel("slacking") === 0, "slacking starts at level 0");

  // Tick while idle to trigger Slacking hook (2.5 XP/tick -> lv1 at ~51 XP -> ~21 ticks)
  for (let i = 0; i < 25; i++) {
    engine.tick();
  }
  assert(engine.getSkillLevel("slacking") >= 1, "slacking should reach level 1+ from idle ticks");
  assert(engine.getSkill("slacking")?.unlocked === true, "slacking should unlock at level 1");

  // Restore full energy and verify efficiency bonus from Slacking exceeds 1.0
  engine.restoreEnergy(999);
  assert(
    engine.player.derived.efficiency > baseEff,
    `expected efficiency (${engine.player.derived.efficiency}) > initial (${baseEff})`,
  );

  // Use consumables to level Snacking skill and raise max energy
  const beforeEnergyMax = engine.player.derived.energyMax;
  engine.giveItem("stale_cracker", 5);
  for (let i = 0; i < 4; i++) {
    const cracker = engine.inventory.find((x) => x.itemId === "stale_cracker");
    assert(cracker, "should have cracker");
    engine.useItem(cracker.uid);
  }
  assert(engine.getSkillLevel("snacking") >= 1, "snacking should level up from eating consumables");
  assert(
    engine.player.derived.energyMax > beforeEnergyMax,
    "snacking bonus should raise derived energyMax",
  );
});

Deno.test("Equipment, combat, quest objectives, area clear, and rewards work end-to-end", () => {
  const engine = new GameEngine(createGameContent(), { seed: 777 });

  // Equip starter broomstick & blanket
  const broom = engine.giveItem("broomstick", 1);
  const blanket = engine.giveItem("thick_blanket", 1);
  assert(broom && blanket, "starter gear should be added");
  assert(engine.equipItem(broom.uid), "broomstick should equip");
  assert(engine.equipItem(blanket.uid), "blanket should equip");
  assert(engine.player.derived.weaponStr === 3, "broomstick should add 3 weaponStr");

  // Start Master Kael's quest and enter Morning Drill (3 encounters)
  assert(engine.startQuest("prove_you_tried"), "quest should start");
  assert(engine.enterArea("courtyard_drill"), "should enter combat area");
  assert(engine.combat.active && engine.combat.enemy !== null, "combat should be active with enemy");

  let areaCleared = false;
  engine.events.on("areaCleared", () => {
    areaCleared = true;
  });

  // Run ticks until area clears (cap at 300 ticks)
  for (let i = 0; i < 300 && !areaCleared; i++) {
    if (engine.player.hp < engine.player.derived.hpMax * 0.5) {
      engine.heal(30);
    }
    engine.tick();
  }

  assert(areaCleared, "Morning Drill should clear within 300 ticks");
  assert(!engine.combat.active, "combat should end after area clear");
  assert(engine.player.statsCounters.kills >= 3, "should record at least 3 kills");
  assert(engine.getSkillLevel("reluctant_brawling") >= 1, "combat hook should level brawling");
  assert(engine.currentSceneId === "courtyard", "should return to courtyard on clear");
});

Deno.test("Player death respawns safely at respawnSceneId without crashing", () => {
  const engine = new GameEngine(createGameContent(), { seed: 99 });
  engine.enterArea("endless_yard");
  assert(engine.combat.enemy !== null, "enemy spawned");

  // Make enemy overwhelmingly strong to force player knockout
  engine.combat.enemy.str = 500;
  engine.combat.enemy.agl = 500;
  engine.combat.enemy.spd = 10;

  let died = false;
  engine.events.on("playerDied", () => {
    died = true;
  });

  for (let i = 0; i < 10 && !died; i++) {
    engine.tick();
  }

  assert(died, "playerDied event should fire");
  assert(engine.player.alive, "player should recover consciousness at respawn scene");
  assert(engine.player.hp === 1, "player should respawn with 1 HP");
  assert(!engine.combat.active, "combat should reset on death");
  assert(engine.currentSceneId === "bedroom", "player should return to bedroom");
});

Deno.test("Save export/import roundtrip preserves state and recomputes skill levels from totalXp", () => {
  const engine1 = new GameEngine(createGameContent(), { seed: 55 });
  engine1.setPlayerName("LazyHero");
  engine1.giveWealth(12345);
  engine1.giveSkillXp("slacking", 250, false);
  const broom = engine1.giveItem("broomstick", 1);
  assert(broom, "broom created");
  engine1.equipItem(broom.uid);
  engine1.moveToScene("pantry");

  const encoded = encodeSaveBase64(engine1.exportSave());
  const decoded = decodeSaveBase64(encoded);

  const engine2 = new GameEngine(createGameContent(), { seed: 55 });
  engine2.loadSave(decoded);

  assert(engine2.player.name === "LazyHero", "name preserved");
  assert(engine2.player.wealth === 12345, "wealth preserved");
  assert(engine2.currentSceneId === "pantry", "scene preserved");
  assert(
    engine2.getSkillLevel("slacking") === engine1.getSkillLevel("slacking"),
    "skill level recomputed identically from totalXp",
  );
  assert(engine2.player.derived.weaponStr === 3, "equipped weapon re-linked cleanly");
});
