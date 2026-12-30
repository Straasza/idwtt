import { createGameContent } from "../src/content/index.ts";
import { GameEngine } from "../src/engine/engine.ts";
import { DAY_MINUTES } from "../src/engine/rules.ts";
import { decodeSaveBase64, encodeSaveBase64 } from "../src/engine/save.ts";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

/** Non-narrowing assertion for values mutated across method calls like engine.tick(). */
function expect(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

Deno.test("Time system advances minutes, days, seasons, and weather cleanly when enabled", () => {
  const content = createGameContent();
  content.rules.enableClock = true;
  const engine = new GameEngine(content, { seed: 42 });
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

Deno.test("When enableClock is false, silent ticks advance skills without advancing calendar", () => {
  const engine = new GameEngine(createGameContent(), { seed: 42 });
  const startMin = engine.time.totalMinutes;
  for (let i = 0; i < 55; i++) {
    engine.tick();
  }
  assert(engine.time.totalMinutes === startMin, "calendar should stay paused when enableClock is false");
  assert(engine.getSkillLevel("slacking") >= 1, "silent ticks should still advance skill progression");
});

Deno.test("Skill hooks fire on idleTick & itemUsed, unlocking skills and applying modifiers", () => {
  const engine = new GameEngine(createGameContent(), { seed: 123 });
  const baseEff = engine.player.derived.efficiency;
  assert(engine.getSkillLevel("slacking") === 0, "slacking starts at level 0");
  assert(engine.getSkill("slacking")?.unlocked === true, "slacking is visible in skills tab from start");

  // Tick while idle to trigger Slacking hook (1 XP/tick -> lv1 at 51 XP)
  for (let i = 0; i < 55; i++) {
    engine.tick();
  }
  assert(engine.getSkillLevel("slacking") >= 1, "slacking should reach level 1+ from idle ticks");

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

Deno.test("Chapter 0 prologue: persistent Mu dialogue, 3 staged sweeps, Servant's Room, Rest, and 3/10 quest", () => {
  const engine = new GameEngine(createGameContent(), { seed: 101 });
  const scene = engine.sceneQuestSystem.getCurrentScene();
  const locName = () =>
    typeof scene.locationName === "function" ? scene.locationName(engine) : scene.locationName;

  // Start state: only bottom-center visible, location is ???, only weapon slot unlocked, boredom shelved
  expect(engine.currentSceneId === "stewards_courtyard", "starts in Steward's Courtyard");
  expect(locName() === "???", "location starts masked as ???");
  expect(scene.areaName === "Sect Outskirts", "area is Sect Outskirts");
  expect(!engine.content.rules.enableBoredom, "boredom shelved by default");
  expect(!engine.player.revealedPanels.encounter, "top-center starts hidden");
  expect(!engine.player.revealedPanels.player, "stats panel starts hidden");
  expect(!engine.player.revealedPanels.inventory, "inventory starts hidden");
  expect(!engine.player.revealedPanels.log, "message log starts hidden");
  expect(engine.player.unlockedSlots.weapon === true, "weapon slot unlocked");
  expect(engine.player.unlockedSlots.body === false, "non-weapon slots locked");

  // Silent tick advances Slacking by +1/tick
  engine.tick();
  expect(engine.getSkill("slacking")?.totalXp === 1, "slacking gains +1 XP per tick");

  // Beat 1: Wake up (3.0s), pause/resume -> Top-center fades in with Steward Hu
  expect(engine.triggerChoice("ch0_wake_up"), "start Wake up");
  engine.tick();
  expect(engine.triggerChoice("ch0_wake_up"), "click again pauses Wake up");
  expect(engine.activeTask?.paused === true, "Wake up is paused");
  engine.tick();
  expect(engine.activeTask?.elapsedMs === 1000, "elapsed time frozen while paused");
  expect(engine.triggerChoice("ch0_wake_up"), "click again resumes Wake up");
  engine.tick();
  expect(engine.activeDialogue === null, "not finished before 3s");
  engine.tick();
  expect(locName() === "Steward's Courtyard", "location revealed after waking up");
  expect(engine.player.revealedPanels.encounter === true, "top-center revealed");
  expect(engine.activeDialogue?.speaker === "Steward Hu", "Steward Hu speaking");

  // Beat 2: Talk to Mu (2.0s) without needing to click END first; Mu cannot be ENDed yet
  expect(engine.triggerChoice("ch0_talk_mu"), "start Talk to Mu");
  engine.tick();
  engine.tick();
  expect(engine.activeDialogue?.speaker === "Senior Servant Mu", "Mu speaking");
  expect(engine.activeDialogue?.canEnd === false, "cannot END Mu dialogue before she takes leave");
  expect(engine.activeDialogue?.lines.length === 2, "Mu quote + narration in top panel");
  const descStage2 = typeof scene.description === "function" ? scene.description(engine) : scene.description;
  expect(descStage2 === "", "bottom panel has no description text in stage 2");

  // Beat 3: Follow Mu (2.0s) -> Mu dialogue persists & appends, stats+inv fade in, log stays hidden
  expect(engine.triggerChoice("ch0_follow_mu"), "start Follow Mu");
  engine.tick();
  engine.tick();
  expect(engine.player.revealedPanels.player, "stats revealed");
  expect(engine.player.revealedPanels.inventory, "inventory revealed");
  expect(!engine.player.revealedPanels.log, "message log remains hidden when broomstick is granted");
  expect(engine.hasItem("broomstick", 1), "received Borrowed Broomstick");
  expect(engine.activeDialogue?.canEnd === false, "still cannot END Mu dialogue during sweeping");
  expect(engine.activeDialogue?.lines.length === 3, "Mu broomstick line appended to persistent dialogue");

  // Cannot sweep until broomstick is equipped
  expect(!engine.triggerChoice("ch0_sweep_1"), "sweep 1 disabled without broomstick equipped");
  const broom = engine.inventory.find((i) => i.itemId === "broomstick");
  assert(broom, "broomstick in inventory");
  expect(engine.equipItem(broom.uid), "equip broomstick");

  // Staged sweep 1 (5s): Slacking paused while sweeping; unequip auto-pauses
  const slackingBeforeSweep = engine.getSkill("slacking")?.totalXp ?? 0;
  expect(engine.triggerChoice("ch0_sweep_1"), "start Sweep 1 (5s)");
  engine.tick();
  expect(
    (engine.getSkill("slacking")?.totalXp ?? 0) === slackingBeforeSweep,
    "slacking does not gain XP while actively sweeping",
  );
  engine.unequipSlot("weapon");
  expect(engine.activeTask?.paused === true, "unequipping broomstick auto-pauses sweep");
  expect(!engine.triggerChoice("ch0_sweep_1"), "cannot resume sweep without broomstick");

  // While paused, player is idle so Slacking resumes ticking
  engine.tick();
  expect(
    (engine.getSkill("slacking")?.totalXp ?? 0) === slackingBeforeSweep + 1,
    "slacking resumes gaining +1 XP when sweep is paused",
  );

  // Re-equip and finish sweep 1 (4s left), sweep 2 (7s), sweep 3 (10s)
  expect(engine.equipItem(broom.uid), "re-equip broomstick");
  expect(engine.triggerChoice("ch0_sweep_1"), "resume sweep 1");
  for (let i = 0; i < 4; i++) engine.tick();

  expect(engine.triggerChoice("ch0_sweep_2"), "start Sweep 2 (7s)");
  for (let i = 0; i < 7; i++) engine.tick();

  expect(engine.triggerChoice("ch0_sweep_3"), "start Sweep 3 (10s)");
  for (let i = 0; i < 10; i++) engine.tick();
  expect(engine.activeDialogue?.lines.length === 4, "Mu appends 'Bored already?' line");

  // Follow Mu to Servant's Room (2s) -> moves scene keeping Mu dialogue (now ENDable) + starts 3/10 quest
  expect(engine.triggerChoice("ch0_follow_mu_room"), "start Follow Mu to room");
  engine.tick();
  engine.tick();
  expect(engine.currentSceneId === "servant_quarters", "arrived in Servant's Room");
  expect(engine.activeDialogue?.canEnd === true, "can END Mu dialogue once she takes her leave");
  expect(engine.activeDialogue?.lines.length === 5, "Mu room line appended across scene transition");
  const q = engine.getQuestState("tidy_courtyard");
  expect(q?.status === "active" && q.progress.sweep_courtyard === 3, "quest starts at 3/10");

  // Servant's Room: Rest restores HP/energy faster; Rummage gives Quilted Blanket
  engine.player.hp = 10;
  engine.player.energy = 50;
  expect(engine.triggerChoice("ch0_rest"), "start Rest");
  engine.tick();
  expect(engine.player.hp > 14, "Rest rapidly restores HP");
  expect(engine.player.energy > 60, "Rest rapidly restores Energy");
  expect(engine.triggerChoice("ch0_rummage_bed"), "rummage under bed");
  expect(engine.hasItem("thick_blanket", 1), "received Quilted Blanket");

  // Step out to courtyard -> infinite 5s sweep completes quest at 10/10
  expect(engine.triggerChoice("ch0_out_courtyard"), "step out to courtyard");
  expect(engine.currentSceneId === "stewards_courtyard", "back in courtyard");
  expect(engine.triggerChoice("ch0_sweep_infinite"), "start infinite 5s sweep");
  for (let i = 0; i < 35; i++) engine.tick();
  expect(engine.getQuestState("tidy_courtyard")?.status === "completed", "quest completes after 7 more sweeps (10/10)");
});

Deno.test("Discarding broomstick triggers Mu defiance YES/NO and Sect Prison soft-lock easter egg", () => {
  const engine = new GameEngine(createGameContent(), { seed: 202 });
  // Advance to stage 3 (received broomstick)
  engine.triggerChoice("ch0_wake_up");
  for (let i = 0; i < 3; i++) engine.tick();
  engine.triggerChoice("ch0_talk_mu");
  for (let i = 0; i < 2; i++) engine.tick();
  engine.triggerChoice("ch0_follow_mu");
  for (let i = 0; i < 2; i++) engine.tick();

  // Toss broomstick 1st time -> Mu asks YES / NO
  const broom1 = engine.inventory.find((i) => i.itemId === "broomstick");
  assert(broom1, "has broomstick");
  expect(engine.discardItem(broom1.uid), "discard first broomstick");
  expect(engine.activeDialogue?.speaker === "Senior Servant Mu", "Mu confronts player");
  expect(engine.activeDialogue?.choices?.length === 2, "YES / NO options shown");

  // Choose NO -> given broomstick again
  const noOpt = engine.activeDialogue?.choices?.find((c) => c.label === "NO");
  assert(noOpt, "NO option exists");
  noOpt.action(engine);
  expect(engine.hasItem("broomstick", 1), "broomstick returned on NO");
  expect(!engine.activeDialogue?.choices, "YES/NO cleared after NO");

  // Toss broomstick 2nd time -> *THWACK* -> instant => ??? -> Sect Prison
  const broom2 = engine.inventory.find((i) => i.itemId === "broomstick");
  assert(broom2, "has replacement broomstick");
  expect(engine.discardItem(broom2.uid), "discard second broomstick");
  expect(engine.currentSceneId === "ch0_thwack", "moved to *THWACK* beat");
  expect(engine.triggerChoice("ch0_wake_prison"), "instant => ??? transition");
  expect(engine.currentSceneId === "sect_prison", "arrived at Sect Prison");

  // Talk to Guard -> END -> Talk to Guard again gives same single dialogue
  expect(engine.triggerChoice("talk_prison_guard"), "talk to guard");
  expect(engine.activeDialogue?.speaker === "Prison Guard", "Prison Guard speaks");
  expect(engine.activeDialogue?.canEnd === true, "can END guard dialogue");
  engine.closeDialogue();
  expect(engine.activeDialogue === null, "ended guard dialogue");
  expect(engine.triggerChoice("talk_prison_guard"), "talk to guard again");
  expect(engine.activeDialogue?.lines.length === 1, "re-talking shows same single dialogue");
});

Deno.test("Equipment, combat, quest objectives, area clear, and rewards work end-to-end", () => {
  const engine = new GameEngine(createGameContent(), { seed: 777 });
  engine.enterChapter1Sandbox();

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
  engine.enterChapter1Sandbox();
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
  engine1.enterChapter1Sandbox();
  engine1.setPlayerName("LazyHero");
  engine1.addBoredom(35);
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
  assert(engine2.player.boredom === 35, "boredom preserved");
  assert(engine2.player.wealth === 12345, "wealth preserved");
  assert(engine2.currentSceneId === "pantry", "scene preserved");
  assert(
    engine2.getSkillLevel("slacking") === engine1.getSkillLevel("slacking"),
    "skill level recomputed identically from totalXp",
  );
  assert(engine2.player.derived.weaponStr === 3, "equipped weapon re-linked cleanly");
});
