import type { ContentPack } from "./registry.ts";

export interface VerificationIssue {
  severity: "error" | "warning";
  path: string;
  message: string;
}

/**
 * Static content integrity verifier (inspired by YAIR's verifier.js).
 * Run in `deno test` so broken references fail immediately before shipping.
 */
export function verifyContentPack(pack: ContentPack): VerificationIssue[] {
  const issues: VerificationIssue[] = [];
  const err = (path: string, message: string) => issues.push({ severity: "error", path, message });
  const warn = (path: string, message: string) => issues.push({ severity: "warning", path, message });

  if (!pack.scenes.has(pack.rules.startSceneId)) {
    err("rules.startSceneId", `Start scene "${pack.rules.startSceneId}" does not exist.`);
  }
  if (!pack.scenes.has(pack.rules.respawnSceneId)) {
    err("rules.respawnSceneId", `Respawn scene "${pack.rules.respawnSceneId}" does not exist.`);
  }
  if (!pack.titles.has(pack.rules.startTitleId)) {
    err("rules.startTitleId", `Start title "${pack.rules.startTitleId}" does not exist.`);
  }
  if (!pack.weather.has(pack.rules.startWeatherId)) {
    err("rules.startWeatherId", `Start weather "${pack.rules.startWeatherId}" does not exist.`);
  }

  for (const w of pack.weather.all()) {
    for (const [season, list] of Object.entries(w.transitions)) {
      for (const tr of list) {
        if (!pack.weather.has(tr.to)) {
          err(`weather.${w.id}.${season}`, `Transition target "${tr.to}" does not exist.`);
        }
        if (tr.minMinutes > tr.maxMinutes) {
          warn(`weather.${w.id}.${season}`, `minMinutes (${tr.minMinutes}) > maxMinutes (${tr.maxMinutes}).`);
        }
      }
    }
  }

  for (const item of pack.items.all()) {
    if (item.applyEffect && !pack.effects.has(item.applyEffect.effectId)) {
      err(`items.${item.id}`, `applyEffect "${item.applyEffect.effectId}" does not exist.`);
    }
    if (item.equipSlot && item.stackable) {
      warn(`items.${item.id}`, `Equippable item is marked stackable (usually should be false).`);
    }
  }

  for (const skill of pack.skills.all()) {
    for (const ms of skill.milestones ?? []) {
      if (ms.grantTitleId && !pack.titles.has(ms.grantTitleId)) {
        err(`skills.${skill.id}.milestone.${ms.level}`, `Title "${ms.grantTitleId}" does not exist.`);
      }
    }
  }

  for (const enemy of pack.enemies.all()) {
    for (const drop of enemy.drops) {
      if (!pack.items.has(drop.itemId)) {
        err(`enemies.${enemy.id}.drops`, `Drop item "${drop.itemId}" does not exist.`);
      }
    }
  }

  for (const area of pack.areas.all()) {
    if (area.enemies.length === 0) {
      err(`areas.${area.id}`, `Area has no enemies configured.`);
    }
    for (const entry of area.enemies) {
      if (!pack.enemies.has(entry.enemyId)) {
        err(`areas.${area.id}.enemies`, `Enemy "${entry.enemyId}" does not exist.`);
      }
    }
    if (!pack.scenes.has(area.returnSceneId)) {
      err(`areas.${area.id}.returnSceneId`, `Return scene "${area.returnSceneId}" does not exist.`);
    }
    for (const drop of area.areaDrops ?? []) {
      if (!pack.items.has(drop.itemId)) {
        err(`areas.${area.id}.areaDrops`, `Area drop item "${drop.itemId}" does not exist.`);
      }
    }
  }

  for (const startItem of pack.startingItems ?? []) {
    if (!pack.items.has(startItem.itemId)) {
      err("startingItems", `Starting item "${startItem.itemId}" does not exist.`);
    }
  }

  for (const actionId of pack.startingActions ?? []) {
    if (!pack.actions.has(actionId)) {
      err("startingActions", `Starting action "${actionId}" does not exist.`);
    }
  }

  return issues;
}
