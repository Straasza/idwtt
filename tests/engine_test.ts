import { createGameContent } from "../src/content/index.ts";
import { collectDialogues, nar, npc } from "../src/engine/dialogueBuilder.ts";
import { GameEngine } from "../src/engine/engine.ts";
import { Registry } from "../src/engine/registry.ts";
import { formatRequirementSpec, req } from "../src/engine/requirements.ts";
import { DAY_MINUTES } from "../src/engine/rules.ts";
import { decodeSaveBase64, encodeSaveBase64 } from "../src/engine/save.ts";
import { formatCalendarTime, seasonFromMonth } from "../src/engine/time.ts";
import type { TrialDef } from "../src/engine/types.ts";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

/** Non-narrowing assertion for values mutated across method calls like engine.tick(). */
function expect(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

Deno.test("Time system starts at 1/1/1 7:00 (Chinese calendar), formats 5-min increments, and advances days cleanly", () => {
  const content = createGameContent();
  content.rules.enableClock = true;
  const engine = new GameEngine(content, { seed: 42 });
  assert(formatCalendarTime(engine.time) === "1/1/1 7:00", "starts at 1/1/1 7:00");
  assert(engine.time.season === "spring" && engine.time.dayOfWeek === 0, "starts Mon. in Spring");
  assert(
    seasonFromMonth(1) === "spring" &&
      seasonFromMonth(4) === "summer" &&
      seasonFromMonth(7) === "autumn" &&
      seasonFromMonth(10) === "winter",
    "Chinese calendar seasonal boundaries (1-3 Spring, 4-6 Summer, 7-9 Autumn, 10-12 Winter)",
  );

  // Same 1 min/tick pacing, but formatted display steps in 5-minute increments (:00 -> :05)
  engine.tick();
  engine.tick();
  engine.tick();
  engine.tick();
  assert(engine.time.minute === 4, "internal pacing remains 1 min/tick");
  assert(formatCalendarTime(engine.time) === "1/1/1 7:00", "minutes 0-4 display as :00");
  engine.tick();
  assert(formatCalendarTime(engine.time) === "1/1/1 7:05", "minute 5 steps display to :05");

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
  const content = createGameContent();
  content.rules.enableClock = false;
  const engine = new GameEngine(content, { seed: 42 });
  const startMin = engine.time.totalMinutes;
  for (let i = 0; i < 185; i++) {
    engine.tick();
  }
  assert(engine.time.totalMinutes === startMin, "calendar should stay paused when enableClock is false");
  assert(engine.getSkillLevel("slacking") >= 1, "silent ticks should still advance skill progression");
});

Deno.test("Skill hooks invisibly level Lv.0 skills until Lv.1 unlock and apply modifiers", () => {
  const engine = new GameEngine(createGameContent(), { seed: 123 });
  const baseEff = engine.player.derived.efficiency;
  assert(engine.getSkillLevel("slacking") === 0, "slacking starts at level 0");
  assert(engine.getSkill("slacking")?.unlocked === false, "slacking stays hidden at Lv.0 until unlocked");

  // Steep passive curve: 180 idle ticks to unlock Slacking Lv.1 (prevents AFK log spam)
  for (let i = 0; i < 100; i++) {
    engine.tick();
  }
  assert(engine.getSkillLevel("slacking") === 0, "still Lv.0 at 100 ticks");
  assert(engine.getSkill("slacking")?.unlocked === false, "still hidden before Lv.1");

  for (let i = 0; i < 85; i++) {
    engine.tick();
  }
  assert(engine.getSkillLevel("slacking") === 1, "slacking unlocks at Lv.1 after 180 idle ticks");
  assert(engine.getSkill("slacking")?.unlocked === true, "slacking shown in skills tab once Lv.1");
  assert(
    engine.logs.some((l) => l.text === "Slacking unlocked"),
    "unlock prints '<skill> unlocked' to event log",
  );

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

  // Fasting also uses steep passive curve (1 XP/tick at 0 energy -> 180 ticks for Lv.1)
  engine.player.energy = 0;
  for (let i = 0; i < 60; i++) engine.tick();
  assert(engine.getSkillLevel("empty_stomach") === 0, "Fasting does not blow up after 1 minute at 0 energy");
  for (let i = 0; i < 125; i++) engine.tick();
  assert(engine.getSkillLevel("empty_stomach") === 1, "Fasting unlocks at Lv.1 after 180 ticks at 0 energy");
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
  expect(locName() === "Courtyard", "location revealed as Courtyard after waking up");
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

  // Beat 3: Follow Mu (2.0s) -> ONLY bottom-left Inventory fades in (1-by-1 panel reveal)
  expect(engine.triggerChoice("ch0_follow_mu"), "start Follow Mu");
  engine.tick();
  engine.tick();
  expect(!engine.player.revealedPanels.player, "stats stays hidden until broomstick is equipped");
  expect(engine.player.revealedPanels.inventory, "inventory fades in when broomstick is granted");
  expect(!engine.player.revealedPanels.log, "message log stays hidden until first sweep completes");
  expect(engine.hasItem("broomstick", 1), "received Borrowed Broomstick");
  expect(engine.activeDialogue?.canEnd === false, "still cannot END Mu dialogue during sweeping");
  expect(engine.activeDialogue?.lines.length === 3, "Mu broomstick line appended to persistent dialogue");

  // Cannot sweep until broomstick is equipped; equipping reveals upper-left Stats panel
  expect(engine.getSkill("cleaning")?.unlocked === false, "Cleaning starts hidden at Lv.0");
  expect(!engine.triggerChoice("ch0_sweep_1"), "sweep 1 disabled without broomstick equipped");
  const broom = engine.inventory.find((i) => i.itemId === "broomstick");
  assert(broom, "broomstick in inventory");
  expect(engine.equipItem(broom.uid), "equip broomstick");
  expect(engine.player.revealedPanels.player, "upper-left stats panel fades in on equipping broomstick");
  expect(!engine.player.revealedPanels.log, "message log still hidden until first sweep completes");

  // Staged sweep 1 (2.0s): Slacking paused while sweeping; unequip auto-pauses
  const slackingBeforeSweep = engine.getSkill("slacking")?.totalXp ?? 0;
  expect(engine.triggerChoice("ch0_sweep_1"), "start Sweep 1 (2.0s)");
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

  // Re-equip and finish sweep 1 (1s left -> reveals Message Log + unlocks Cleaning Lv.1!)
  expect(engine.equipItem(broom.uid), "re-equip broomstick");
  expect(engine.triggerChoice("ch0_sweep_1"), "resume sweep 1");
  engine.tick();
  expect(engine.player.revealedPanels.log, "message log fades in on completing first sweep");
  expect(
    engine.logs[0]?.text === "Equipped Borrowed Broomstick.",
    `log fade-in starts at "Equipped Borrowed Broomstick.", got "${engine.logs[0]?.text}"`,
  );
  expect(
    !engine.logs.some((l) => l.text.includes("Steward Hu:")),
    "pre-equip prologue dialogue trimmed from faded-in message log",
  );
  expect(engine.getSkillLevel("cleaning") === 1, "first sweep unlocks Cleaning directly at Lv.1");
  expect(engine.getSkill("cleaning")?.unlocked === true, "Cleaning now visible in Skills tab");
  expect(engine.logs.some((l) => l.text === "Cleaning unlocked"), "event log shows 'Cleaning unlocked'");

  expect(engine.triggerChoice("ch0_sweep_2"), "start Sweep 2 (3.0s)");
  for (let i = 0; i < 3; i++) engine.tick();
  expect((engine.getSkill("cleaning")?.currentXp ?? 0) === 15, "Sweep 2 grants +15 Cleaning XP");

  expect(engine.triggerChoice("ch0_sweep_3"), "start Sweep 3 (4.5s)");
  for (let i = 0; i < 5; i++) engine.tick();
  expect(engine.activeDialogue?.lines.length === 4, "Mu appends 'Bored already?' line");
  expect((engine.getSkill("cleaning")?.currentXp ?? 0) === 30, "Sweep 3 grants +15 Cleaning XP");

  // Follow Mu to Servant's Room (2s) -> moves scene keeping Mu dialogue (now ENDable), starts 3/10 quest
  expect(engine.triggerChoice("ch0_follow_mu_room"), "start Follow Mu to room");
  engine.tick();
  engine.tick();
  expect(engine.currentSceneId === "servant_quarters", "arrived in Servant's Room");
  expect(engine.activeDialogue?.canEnd === true, "can END Mu dialogue once she takes her leave");
  expect(engine.activeDialogue?.lines.length === 5, "Mu room line appended across scene transition");
  const q = engine.getQuestState("tidy_courtyard");
  expect(q?.status === "active" && q.progress.sweep_courtyard === 3, "quest starts at 3/10");

  // Servant's Room: continuous Rest restores HP/energy per tick & toggles off cleanly; Rummage gives Quilted Blanket
  expect(engine.player.derived.energyMax === 50, "starting energyMax is 50");
  engine.player.hp = 10;
  engine.player.energy = 10;
  expect(engine.triggerChoice("ch0_rest"), "start continuous Rest");
  expect(engine.activeTask?.continuous === true, "Rest runs as a continuous task");
  engine.tick();
  expect(engine.player.hp > 14, "Rest rapidly restores HP");
  expect(engine.player.energy > 17, "Rest rapidly restores Energy");
  expect(engine.triggerChoice("ch0_rest"), "clicking active continuous Rest stops it");
  expect(engine.activeTask === null, "continuous Rest stopped cleanly");
  expect(engine.triggerChoice("ch0_rummage_bed"), "rummage under bed");
  expect(engine.hasItem("thick_blanket", 1), "received Quilted Blanket");

  // Step out to Courtyard -> Labor Hall is unlocked; Mu shows [?] while quest is active
  const wealthBefore = engine.player.wealth;
  expect(engine.triggerChoice("ch0_out_courtyard"), "step out to courtyard");
  expect(engine.currentSceneId === "stewards_courtyard", "back in courtyard");
  expect(engine.triggerChoice("ch0_to_labor_hall"), "enter Servant Labor Hall");
  expect(engine.currentSceneId === "servant_labor_hall", "arrived at Servant Labor Hall");
  const hallScene = engine.sceneQuestSystem.getCurrentScene();
  const hallDesc = () =>
    typeof hallScene.description === "function" ? hallScene.description(engine) : hallScene.description;
  expect(
    hallDesc().includes("A drunk Old Man seems to be sleeping at the hall entrance."),
    "first entry to Labor Hall shows extra drunk Old Man line",
  );
  const muChoice = hallScene.choices.find((c) => c.id === "ch0_hall_talk_mu");
  const baiChoice = hallScene.choices.find((c) => c.id === "ch0_hall_talk_old_bai");
  assert(muChoice && baiChoice, "Mu and Old Bai choices exist in Labor Hall");
  const muLabel = () => engine.getChoiceLabel(muChoice);
  const baiLabel = () => engine.getChoiceLabel(baiChoice);
  expect(muLabel() === "[?] Talk to Mu", "Mu shows [?] while sweeping quest is pending");
  expect(baiLabel() === "Talk to Drunk Old Man", "Old Bai initially labeled Drunk Old Man");

  // Drunk Old Man before asking Mu: unnamed speaker + unnamed narration
  expect(engine.triggerChoice("ch0_hall_talk_old_bai"), "talk to Drunk Old Man without wine");
  expect(engine.activeDialogue?.speaker === "Drunk Old Man", "initially named Drunk Old Man");
  expect(
    engine.activeDialogue?.lines[0]?.text === "The drunk old man is hunched over, nodding off.",
    "initial narration refers to 'The drunk old man'",
  );
  expect(!engine.activeDialogue?.choices, "no Plum Wine option without wine");

  // Ask Mu about the drunk old man (one-time) -> flips name & narration to Old Bai
  expect(engine.triggerChoice("ch0_hall_talk_mu"), "talk to Mu to ask about drunk old man");
  const askBaiOpt = engine.activeDialogue?.choices?.find((c) => c.id === "ask_about_old_bai");
  assert(askBaiOpt, "Ask about the drunk old man option shown");
  askBaiOpt.action(engine);
  expect(
    engine.activeDialogue?.lines.some((l) => l.text.includes("Oh, Old Bai?")),
    "Mu identifies Old Bai",
  );
  expect(baiLabel() === "Talk to Old Bai", "choice button updates to Talk to Old Bai");
  expect(engine.triggerChoice("ch0_hall_talk_mu"), "re-open Mu dialogue");
  expect(
    !engine.activeDialogue?.choices?.some((c) => c.id === "ask_about_old_bai"),
    "Ask about the drunk old man option is one-time only",
  );

  // Old Bai now named Old Bai with updated narration; gives hint when given 1x Plum Wine
  engine.giveItem("plum_wine", 1);
  expect(engine.triggerChoice("ch0_hall_talk_old_bai"), "talk to Old Bai with Plum Wine");
  expect(engine.activeDialogue?.speaker === "Old Bai", "speaker updated to Old Bai");
  expect(
    engine.activeDialogue?.lines[0]?.text === "Old Bai is hunched over, nodding off.",
    "narration updated back to 'Old Bai is hunched over, nodding off.'",
  );
  const giveWineOpt = engine.activeDialogue?.choices?.find((c) => c.id === "give_plum_wine");
  assert(giveWineOpt, "Give 1x Plum Wine option shown");
  giveWineOpt.action(engine);
  expect(!engine.hasItem("plum_wine", 1), "Plum Wine consumed");
  expect(
    engine.activeDialogue?.lines.some((l) => l.text.includes("introduce yourself in the Courtyard")),
    "Old Bai drops default hint",
  );

  // Return to Courtyard -> sweep 7 more times (10/10) marks quest ready, auto-stops sweep, shows one-time description + unlocks Gossip
  expect(engine.triggerChoice("ch0_hall_to_courtyard"), "return to Courtyard");
  expect(!engine.triggerChoice("ch0_gossip"), "Gossip hidden before 10/10");
  expect(engine.triggerChoice("ch0_sweep_infinite"), "start infinite 5s sweep");
  for (let i = 0; i < 35; i++) engine.tick();
  expect(engine.getQuestState("tidy_courtyard")?.status === "ready", "quest marks ready at 10/10");
  expect(engine.activeTask === null, "sweeping stops automatically at 10/10");
  expect(!engine.triggerChoice("ch0_sweep_infinite"), "sweeping unavailable once courtyard is 10/10");
  const sweptDesc = typeof scene.description === "function" ? scene.description(engine) : scene.description;
  expect(sweptDesc.startsWith("Courtyard swept!"), "one-time courtyard swept description shown");

  // Gossip (5s infinite) cycles dialogue
  expect(engine.triggerChoice("ch0_gossip"), "start Gossip");
  for (let i = 0; i < 5; i++) engine.tick();
  expect(engine.activeDialogue?.speaker === "Servant Chatter", "Gossip opens Servant Chatter dialogue");
  engine.cancelTask();

  // Turn in to Mu in Labor Hall -> first-visit notice cleared on re-entry; [✓] badge, awards 10c, starts fasting_pills_delivery, unlocks Mortal Market
  expect(engine.triggerChoice("ch0_to_labor_hall"), "head to Labor Hall to turn in");
  expect(
    !hallDesc().includes("A drunk Old Man seems to be sleeping at the hall entrance."),
    "first-entry drunk Old Man line does not repeat on second Labor Hall visit",
  );
  expect(muLabel() === "[✓] Talk to Mu", "Mu shows [✓] when sweeping quest is complete/ready");
  expect(engine.triggerChoice("ch0_hall_talk_mu"), "talk to Mu to turn in");
  expect(engine.activeDialogue?.canEnd === true, "can END Mu conversation in Labor Hall");
  const turnInOpt = engine.activeDialogue?.choices?.find((c) => c.id === "turn_in_tidy_courtyard");
  assert(turnInOpt, "turn-in option shown");
  turnInOpt.action(engine);
  expect(engine.getQuestState("tidy_courtyard")?.status === "completed", "tidy_courtyard completed on turn-in");
  expect(engine.player.wealth === wealthBefore + 10, "turn-in awards 10c");
  expect(engine.getQuestState("fasting_pills_delivery")?.status === "active", "new fasting pills quest started");
  expect(muLabel() === "[?] Talk to Mu", "Mu switches back to [?] for pending fasting pills quest");

  // Return to Courtyard -> one-time description cleared, Mortal Market now reachable
  expect(engine.triggerChoice("ch0_hall_to_courtyard"), "return to Courtyard");
  const afterLeaveDesc = typeof scene.description === "function" ? scene.description(engine) : scene.description;
  expect(!afterLeaveDesc.startsWith("Courtyard swept!"), "one-time notice cleared after leaving Courtyard");
  expect(engine.triggerChoice("ch0_to_market"), "travel to Mortal Market");
  expect(engine.currentSceneId === "mortal_market", "arrived at Mortal Market");

  // Visit General Store -> Shopkeeper Po greets with END; Plum Wine (1x @ 50c, restocks daily)
  expect(engine.triggerChoice("ch0_visit_general_store"), "visit General Store");
  expect(engine.currentSceneId === "general_store", "arrived at General Store");
  expect(engine.activeDialogue?.speaker === "Shopkeeper Po", "Shopkeeper Po greets");
  expect(engine.activeDialogue?.canEnd === true, "Shopkeeper Po dialogue has END");
  expect(engine.getShopStockRemaining("general_store_shop", "plum_wine") === 1, "Plum Wine starts with 1x stock");
  engine.giveWealth(50);
  expect(engine.buyShopItem("general_store_shop", "plum_wine", 1), "buy 1x Plum Wine for 50c");
  expect(engine.getShopStockRemaining("general_store_shop", "plum_wine") === 0, "Plum Wine sold out for today");
  expect(!engine.buyShopItem("general_store_shop", "plum_wine", 1), "cannot buy a second Plum Wine same day");
  engine.removeItem("plum_wine", 1);
  expect(engine.triggerChoice("ch0_general_back_market"), "back to Mortal Market");

  // Visit Apothecary -> Apothecary Duan gives non-discardable crate, updates quest to ready
  expect(engine.triggerChoice("ch0_visit_apothecary"), "visit Apothecary");
  expect(engine.currentSceneId === "apothecary", "arrived at Apothecary");
  expect(engine.activeDialogue?.speaker === "Apothecary Duan", "Apothecary Duan greets");
  const pickupOpt = engine.activeDialogue?.choices?.find((c) => c.id === "pickup_fasting_pills");
  assert(pickupOpt, "pickup fasting pills option shown");
  pickupOpt.action(engine);
  const crate = engine.inventory.find((i) => i.itemId === "crate_fasting_pills");
  assert(crate, "received Crate of Fasting Pills");
  expect(!engine.discardItem(crate.uid), "Crate of Fasting Pills cannot be discarded");
  expect(engine.getQuestState("fasting_pills_delivery")?.status === "ready", "quest ready to turn in to Mu");

  // Apothecary shop: 10x Fasting Pill @ 30c each; buying deducts wealth & stock
  expect(engine.getShopStockRemaining("apothecary_shop", "fasting_pill") === 10, "starts with 10 pills in stock");
  expect(!engine.buyShopItem("apothecary_shop", "fasting_pill", 1), "cannot buy at 10c wealth");
  engine.giveWealth(30);
  expect(engine.buyShopItem("apothecary_shop", "fasting_pill", 1), "buy 1 Fasting Pill for 30c");
  expect(engine.getShopStockRemaining("apothecary_shop", "fasting_pill") === 9, "stock decremented to 9");
  expect(engine.hasItem("fasting_pill", 1), "Fasting Pill added to inventory");

  // Consuming Fasting Pill restores +50 energy (full 50/50 refill) and applies -25% energyDrain buff for 300s
  const baseDrain = engine.player.derived.energyDrainPerTick;
  engine.player.energy = 0;
  const boughtPill = engine.inventory.find((i) => i.itemId === "fasting_pill");
  assert(boughtPill, "has bought fasting pill");
  expect(engine.useItem(boughtPill.uid), "use Fasting Pill");
  expect(engine.player.energy === engine.player.derived.energyMax, "Fasting Pill restores full +50 energy");
  expect(engine.hasEffect("fasting_pill_buff"), "Fasting buff applied");
  const buff = engine.effects.find((e) => e.effectId === "fasting_pill_buff");
  expect(buff?.remainingTicks === 300, "Fasting buff lasts 300s");
  expect(
    Math.abs(engine.player.derived.energyDrainPerTick - baseDrain * 0.75) < 1e-6,
    "Fasting buff reduces energy drain by 25%",
  );

  // Return crate to Mu in Servant Labor Hall -> [✓], +10c, +5 Fasting Pills
  expect(engine.triggerChoice("ch0_apothecary_back_market"), "back to Mortal Market");
  expect(engine.triggerChoice("ch0_market_to_courtyard"), "return from Mortal Market to Courtyard");
  expect(engine.triggerChoice("ch0_to_labor_hall"), "head to Servant Labor Hall");
  expect(muLabel() === "[✓] Talk to Mu", "Mu shows [✓] when ready to turn in crate");
  const wealthPreCrate = engine.player.wealth;
  expect(engine.triggerChoice("ch0_hall_talk_mu"), "talk to Mu with crate");
  const turnInCrateOpt = engine.activeDialogue?.choices?.find((c) => c.id === "turn_in_fasting_pills");
  assert(turnInCrateOpt, "crate turn-in option shown");
  turnInCrateOpt.action(engine);
  expect(!engine.hasItem("crate_fasting_pills", 1), "crate handed over");
  expect(engine.getQuestState("fasting_pills_delivery")?.status === "completed", "quest completed");
  expect(engine.player.wealth === wealthPreCrate + 10, "crate turn-in awards +10c");
  expect(engine.hasItem("fasting_pill", 5), "crate turn-in awards +5 Fasting Pills");
  expect(muLabel() === "Talk to Mu", "quest badge clears after all Mu quests completed");

  // Save/load preserves shopPurchased & shopDailyPurchased remaining stock; Cleaning Lv.3 preserved
  expect(engine.getSkillLevel("cleaning") === 3, "Cleaning reached Lv.3 over the 10 courtyard sweeps");
  const savedAfterShop = encodeSaveBase64(engine.exportSave());
  const restoredShop = new GameEngine(createGameContent(), { seed: 101 });
  restoredShop.loadSave(decodeSaveBase64(savedAfterShop));
  expect(restoredShop.getSkillLevel("cleaning") === 3, "Cleaning Lv.3 preserved across save/load");
  expect(
    restoredShop.getShopStockRemaining("apothecary_shop", "fasting_pill") === 9,
    "remaining finite shop stock preserved across save/load",
  );
  expect(
    restoredShop.getShopStockRemaining("general_store_shop", "plum_wine") === 0,
    "same-day daily shop depletion preserved across save/load",
  );
  restoredShop.timeSystem.advance(DAY_MINUTES);
  expect(
    restoredShop.getShopStockRemaining("general_store_shop", "plum_wine") === 1,
    "daily-restocking Plum Wine refreshes to 1x on new day",
  );
  expect(
    restoredShop.getShopStockRemaining("apothecary_shop", "fasting_pill") === 9,
    "non-daily finite Apothecary stock stays at 9 on new day",
  );

  // Return to Courtyard and verify broomstick discard cutoff after 'Bored already?'
  expect(engine.triggerChoice("ch0_hall_to_courtyard"), "return to Courtyard");
  engine.closeDialogue();
  const broomAfter = engine.inventory.find((i) => i.itemId === "broomstick");
  assert(broomAfter, "still has broomstick");
  expect(engine.discardItem(broomAfter.uid), "discard broomstick after ch0_sweep_3");
  expect(engine.activeDialogue === null, "no defiance dialogue after 'Bored already?'");
  expect(engine.currentSceneId === "stewards_courtyard", "not sent to *THWACK* after ch0_sweep_3");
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

  // Save/load mid-defiance preserves dialogueId and re-hydrates YES / NO options cleanly
  const midDefianceSave = encodeSaveBase64(engine.exportSave());
  const restoredDefiance = new GameEngine(createGameContent(), { seed: 202 });
  restoredDefiance.loadSave(decodeSaveBase64(midDefianceSave));
  expect(restoredDefiance.activeDialogue?.dialogueId === "mu_defiance", "dialogueId persisted");
  expect(restoredDefiance.activeDialogue?.choices?.length === 2, "YES / NO options re-hydrated after reload");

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

Deno.test("Declarative Requirement evaluation, disclosure modes, and completedTasks/seenDialogues persistence", () => {
  const engine = new GameEngine(createGameContent(), { seed: 303 });
  const names = engine.getRequirementNameResolver();

  expect(
    formatRequirementSpec({ req: req.itemEquipped("broomstick"), display: "explicit" }, names) ===
      "Equip Borrowed Broomstick",
    "explicit disclosure formats readable requirement",
  );
  expect(
    formatRequirementSpec({ req: req.itemEquipped("broomstick"), display: "masked" }, names) ===
      "Locked",
    "masked disclosure hides exact target behind Locked",
  );
  expect(
    formatRequirementSpec({ req: req.itemEquipped("broomstick"), display: "hidden" }, names) ===
      null,
    "hidden disclosure returns null",
  );

  expect(!engine.evaluateRequirement(req.taskDone("ch0_wake_up")), "ch0_wake_up not done yet");
  expect(!engine.evaluateRequirement(req.dialogueSeen("hu_orders")), "hu_orders not seen yet");

  engine.triggerChoice("ch0_wake_up");
  for (let i = 0; i < 3; i++) engine.tick();

  expect(engine.evaluateRequirement(req.taskDone("ch0_wake_up")), "ch0_wake_up recorded in completedTasks");
  expect(engine.evaluateRequirement(req.dialogueSeen("hu_orders")), "hu_orders recorded in seenDialogues");
  expect(engine.player.flags.ch0_stage === undefined, "Chapter 0 no longer uses ch0_stage integer flags");

  // Save/load preserves completedTasks and seenDialogues
  const encoded = encodeSaveBase64(engine.exportSave());
  const restored = new GameEngine(createGameContent(), { seed: 303 });
  restored.loadSave(decodeSaveBase64(encoded));
  expect(restored.evaluateRequirement(req.taskDone("ch0_wake_up")), "completedTasks restored");
  expect(restored.evaluateRequirement(req.dialogueSeen("hu_orders")), "seenDialogues restored");
});

Deno.test("Deterministic Trials: cumulative mode unlocks all qualifying tiers and consumes onComplete factors", () => {
  const examTrial: TrialDef = {
    id: "outer_disciple_exam",
    name: "Outer Disciple Exam",
    description: "Deterministic sect admission trial.",
    basePct: 30,
    minPassPct: 50,
    tierMode: "cumulative",
    factors: [
      {
        id: "has_cracker",
        req: req.hasItem("stale_cracker", 1),
        weightPct: 20,
        display: "explicit",
        consume: "onComplete",
      },
      {
        id: "slacking_lv1",
        req: req.skillLevel("slacking", 1),
        weightPct: 25,
        display: "explicit",
      },
      {
        id: "has_wealth",
        req: req.wealth(100),
        weightPct: 25,
        display: "masked",
      },
    ],
    tiers: [
      {
        id: "pass",
        name: "Outer Disciple",
        minPct: 50,
        description: "Admitted to the Outer Sect.",
        onGrant: (ctx) => ctx.setFlag("admitted_outer", true),
      },
      {
        id: "bundle",
        name: "Starter Bundle",
        minPct: 70,
        description: "Granted starter honey buns.",
        onGrant: (ctx) => ctx.giveItem("honey_bun", 2),
      },
      {
        id: "honors",
        name: "Elder's Favor",
        minPct: 90,
        description: "Unlocked extra NPC dialogue.",
        onGrant: (ctx) => ctx.setFlag("elder_favor", true),
      },
    ],
  };

  const pack = createGameContent();
  pack.trials = new Registry([examTrial]);
  const engine = new GameEngine(pack, { seed: 404 });

  // Initially 30% < 50% minPassPct -> cannot attempt
  const ev1 = engine.evaluateTrial("outer_disciple_exam");
  assert(ev1, "trial evaluates");
  expect(ev1.scorePct === 30 && !ev1.canAttempt, "cannot attempt below minPassPct");
  expect(engine.attemptTrial("outer_disciple_exam") === null, "attempt returns null below threshold");

  // Satisfy cracker (+20%) + slacking lv1 (+25%) => 75% (qualifies for 50% pass + 70% bundle, not 90% honors)
  engine.giveItem("stale_cracker", 1);
  engine.unlockSkill("slacking", 1);
  const ev2 = engine.evaluateTrial("outer_disciple_exam");
  assert(ev2, "trial evaluates at 75%");
  expect(ev2.scorePct === 75 && ev2.canAttempt, "can attempt at 75%");
  expect(ev2.qualifiedTiers.length === 2, "qualifies for 2 cumulative tiers");

  const rec = engine.attemptTrial("outer_disciple_exam");
  assert(rec, "trial attempt succeeds");
  expect(rec.scorePct === 75, "records 75%");
  expect(rec.gradeTierId === "bundle", "topTier is bundle");
  expect(rec.unlockedTierIds.join(",") === "pass,bundle", "both pass and bundle tiers unlocked");
  expect(!engine.hasItem("stale_cracker", 1), "consume: onComplete consumed stale_cracker");
  expect(engine.getFlag("admitted_outer", false) === true, "50% tier onGrant ran");
  expect(engine.hasItem("honey_bun", 2), "70% tier onGrant gave 2 honey buns");
  expect(engine.getFlag("elder_favor", false) === false, "90% tier did NOT grant");
  expect(engine.evaluateRequirement(req.trialPassed("outer_disciple_exam", "bundle")), "trialPassed matches tier");
  expect(engine.attemptTrial("outer_disciple_exam") === null, "non-repeatable trial cannot be retaken");
});

Deno.test("Deterministic Trials: grade mode awards single highest tier, applies permanent modifiers, and persists across saves", () => {
  const breakthroughTrial: TrialDef = {
    id: "foundation_breakthrough",
    name: "Foundation Establishment",
    description: "Stamp your permanent foundation grade.",
    basePct: 50,
    minPassPct: 50,
    tierMode: "grade",
    factors: [
      { id: "f1", req: req.hasItem("honey_bun", 1), weightPct: 25, display: "explicit" },
      { id: "f2", req: req.wealth(50), weightPct: 25, display: "explicit" },
    ],
    tiers: [
      {
        id: "flawed",
        name: "Flawed Foundation",
        minPct: 50,
        description: "Permanent -2 STR penalty.",
        modifiers: [{ target: "str", flat: -2 }],
      },
      {
        id: "earth",
        name: "Earth Foundation",
        minPct: 75,
        description: "Permanent +5 STR.",
        modifiers: [{ target: "str", flat: 5 }],
      },
      {
        id: "heaven",
        name: "Heaven Foundation",
        minPct: 100,
        description: "Permanent +12 STR.",
        modifiers: [{ target: "str", flat: 12 }],
      },
    ],
  };

  const makePack = () => {
    const p = createGameContent();
    p.trials = new Registry([breakthroughTrial]);
    return p;
  };

  const engine1 = new GameEngine(makePack(), { seed: 505 });
  const baseStr = engine1.player.derived.str;

  // Hit 75% -> Earth Foundation ONLY (not Flawed's -2 STR!)
  engine1.giveItem("honey_bun", 1);
  const rec = engine1.attemptTrial("foundation_breakthrough");
  assert(rec, "breakthrough succeeds");
  expect(rec.gradeTierId === "earth", "awarded Earth Foundation");
  expect(rec.unlockedTierIds.length === 1 && rec.unlockedTierIds[0] === "earth", "only single grade tier granted");
  expect(engine1.player.derived.str === baseStr + 5, `STR should be ${baseStr + 5}, got ${engine1.player.derived.str}`);

  // Save & load roundtrip keeps permanent Earth Foundation modifier active
  const encoded = encodeSaveBase64(engine1.exportSave());
  const engine2 = new GameEngine(makePack(), { seed: 505 });
  engine2.loadSave(decodeSaveBase64(encoded));
  expect(engine2.player.completedTrials.foundation_breakthrough?.gradeTierId === "earth", "grade persisted");
  expect(
    engine2.player.derived.str === baseStr + 5,
    "permanent foundation modifier re-applied cleanly after save load",
  );
});

Deno.test("DialogueDef: automatic [!] / [?] / [✓] quest badges and atomic EffectBlock execution", () => {
  const pack = createGameContent();
  pack.dialogues.register({
    id: "test_elder_hub",
    speaker: "Test Elder",
    canEnd: true,
    lines: [{ kind: "speech", text: "State your business." }],
    options: [
      {
        id: "accept_fasting",
        label: "Take the errand.",
        showWhen: req.not(
          req.any(
            req.questActive("fasting_pills_delivery"),
            req.questReady("fasting_pills_delivery"),
            req.questDone("fasting_pills_delivery"),
          ),
        ),
        effects: { startQuest: "fasting_pills_delivery" },
      },
    ],
  });

  const engine = new GameEngine(pack, { seed: 606 });
  expect(
    engine.getDialogueQuestBadge("test_elder_hub") === "[!] ",
    "visible standalone startQuest option produces [!] badge automatically",
  );

  // Atomic cost check: spendWealth fails cleanly without granting item
  expect(
    !engine.executeEffects({
      spendWealth: 999,
      giveItems: [{ itemId: "honey_bun", amount: 1 }],
    }),
    "executeEffects aborts atomically when wealth is insufficient",
  );
  expect(!engine.hasItem("honey_bun", 1), "no partial item granted on failed spendWealth");
});

Deno.test("dialogueBuilder compiles nested multi-turn inline replies into flat DialogueDefs", () => {
  const duan = npc("Apothecary Duan");
  const defs = collectDialogues(
    duan.beat("duan_test", [nar("Duan sorts dried herbs."), "Looking for fasting pills?"], {
      options: [
        {
          id: "ask_why",
          label: "Why are they late?",
          reply: {
            lines: "Bandits spooked the herb cart.",
            options: [
              {
                id: "offer_help",
                label: "I'll look into it.",
                reply: "Much appreciated!",
              },
            ],
          },
        },
      ],
    }),
  );

  expect(defs.length === 3, `expected 3 compiled DialogueDefs, got ${defs.length}`);
  const pack = createGameContent();
  for (const d of defs) pack.dialogues.register(d);
  const engine = new GameEngine(pack, { seed: 707 });

  expect(engine.openDialogueDef("duan_test"), "opens root dialogue");
  expect(engine.activeDialogue?.lines.length === 2, "narration + speech compiled");
  const opt1 = engine.activeDialogue?.choices?.find((c) => c.id === "ask_why");
  assert(opt1, "turn-1 option exists");
  opt1.action(engine);
  expect(engine.activeDialogue?.dialogueId === "duan_test__ask_why", "auto-generated turn-2 ID opened");
  const opt2 = engine.activeDialogue?.choices?.find((c) => c.id === "offer_help");
  assert(opt2, "nested turn-2 option exists");
  opt2.action(engine);
  expect(
    engine.activeDialogue?.dialogueId === "duan_test__ask_why__offer_help",
    "nested turn-3 reply opened cleanly",
  );
});

Deno.test("Daily sweeping quest: first run counts as Day 1, refreshes only on new day when inactive, never re-locks progression", () => {
  const engine = new GameEngine(createGameContent(), { seed: 808 });
  expect(engine.content.rules.enableClock === true, "clock is enabled by default");

  // Complete first sweeping quest on Day 1
  engine.startQuest("tidy_courtyard", { sweep_courtyard: 10 });
  const q1 = engine.getQuestState("tidy_courtyard");
  expect(q1?.status === "ready" && q1.completions === 0, "first run ready with completions=0 (no Daily tag yet)");
  engine.moveToScene("servant_labor_hall");
  expect(engine.triggerChoice("ch0_hall_talk_mu"), "talk to Mu for 1st turn-in");
  const firstTurnIn = engine.activeDialogue?.choices?.find((c) => c.id === "turn_in_tidy_courtyard");
  assert(firstTurnIn, "first-time turn-in option shown");
  firstTurnIn.action(engine);
  expect(engine.getQuestState("tidy_courtyard")?.completions === 1, "completions incremented to 1");
  expect(!engine.isDailyQuestAvailable("tidy_courtyard"), "cannot retake daily on same day as first completion");

  // Complete fasting_pills_delivery so Mu's badge reflects daily sweeping cleanly
  engine.completeQuest("fasting_pills_delivery");
  expect(engine.getDialogueQuestBadge("mu_labor_hall") === "", "no Mu badge on Day 1 after both quests done");

  // Advance calendar into Day 2 -> daily refreshes, Mu shows [!]
  engine.timeSystem.advance(DAY_MINUTES);
  expect(engine.isDailyQuestAvailable("tidy_courtyard"), "daily refreshes at start of Day 2");
  expect(engine.getDialogueQuestBadge("mu_labor_hall") === "[!] ", "Mu shows [!] for daily sweeping on Day 2");

  // Accept daily -> resets progress to 0/10, keeps completions=1 (so req.questDone stays true!)
  expect(engine.triggerChoice("ch0_hall_talk_mu"), "talk to Mu on Day 2");
  const acceptDaily = engine.activeDialogue?.choices?.find((c) => c.id === "accept_daily_sweep");
  assert(acceptDaily, "accept daily option shown");
  acceptDaily.action(engine);
  const q2 = engine.getQuestState("tidy_courtyard");
  expect(q2?.status === "active" && q2.progress.sweep_courtyard === 0, "daily starts fresh at 0/10");
  expect(q2?.completions === 1, "completions stays 1 during daily run (shows [Daily] tag)");
  expect(engine.evaluateRequirement(req.questDone("tidy_courtyard")), "monotonic questDone stays true during daily re-run");

  // Advance across midnight into Day 3 while daily is still active -> must NOT refresh or wipe progress
  q2!.progress.sweep_courtyard = 4;
  engine.timeSystem.advance(DAY_MINUTES);
  expect(!engine.isDailyQuestAvailable("tidy_courtyard"), "daily does not refresh while already active");
  expect(engine.getQuestState("tidy_courtyard")?.progress.sweep_courtyard === 4, "in-progress sweeps preserved across day boundary");

  // Finish 10/10 on Day 3 -> Mu offers daily turn-in (+10c), NOT first-time turn-in
  const wealthBefore = engine.player.wealth;
  q2!.progress.sweep_courtyard = 9;
  engine.events.emit("taskCompleted", { sceneId: "stewards_courtyard", choiceId: "ch0_sweep_infinite" });
  expect(engine.getQuestState("tidy_courtyard")?.status === "ready", "daily marks ready at 10/10");
  expect(engine.getDialogueQuestBadge("mu_labor_hall") === "[✓] ", "Mu shows [✓] for ready daily");
  expect(engine.triggerChoice("ch0_hall_talk_mu"), "talk to Mu to turn in daily");
  expect(
    !engine.activeDialogue?.choices?.some((c) => c.id === "turn_in_tidy_courtyard"),
    "first-time turn-in does not reappear on daily run",
  );
  const dailyTurnIn = engine.activeDialogue?.choices?.find((c) => c.id === "turn_in_daily_sweep");
  assert(dailyTurnIn, "daily turn-in option shown");
  dailyTurnIn.action(engine);
  expect(engine.player.wealth === wealthBefore + 10, "daily turn-in awards 10c");
  expect(engine.getQuestState("tidy_courtyard")?.completions === 2, "completions incremented to 2");
  expect(!engine.isDailyQuestAvailable("tidy_courtyard"), "unavailable again on Day 3 after turning in on Day 3");

  // Save/load roundtrip preserves completions & lastCompletedDay
  const saved = encodeSaveBase64(engine.exportSave());
  const loaded = new GameEngine(createGameContent(), { seed: 808 });
  loaded.loadSave(decodeSaveBase64(saved));
  expect(loaded.getQuestState("tidy_courtyard")?.completions === 2, "completions persisted");
  expect(!loaded.isDailyQuestAvailable("tidy_courtyard"), "same-day lock persisted");
  loaded.timeSystem.advance(DAY_MINUTES);
  expect(loaded.isDailyQuestAvailable("tidy_courtyard"), "refreshes cleanly on Day 4 after load");
});
