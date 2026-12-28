import { ENEMY_RANK_LABELS } from "../engine/rules.ts";
import type { EquipSlot } from "../engine/types.ts";

export function formatInt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

export function formatStat(n: number): string {
  if (Math.abs(n) >= 100) return Math.round(n).toLocaleString("en-US");
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function formatEnemyRank(rank: number): { label: string; color: string } {
  const idx = Math.max(0, Math.min(ENEMY_RANK_LABELS.length - 1, Math.floor(rank)));
  const label = ENEMY_RANK_LABELS[idx] ?? "???";
  let color = "#d0d0d0";
  if (rank > 4 && rank <= 7) color = "#ffffff";
  else if (rank > 7 && rank <= 10) color = "#9be3ff";
  else if (rank > 10 && rank <= 13) color = "#98ff98";
  else if (rank > 13 && rank <= 16) color = "#4cff4c";
  else if (rank > 16) color = "#ffe54d";
  return { label, color };
}

export function splitCoins(wealth: number): { gold: number; silver: number; copper: number } {
  const w = Math.max(0, Math.floor(wealth));
  const gold = Math.floor(w / 10000);
  const silver = Math.floor((w % 10000) / 100);
  const copper = w % 100;
  return { gold, silver, copper };
}

export const SLOT_LABELS: Record<EquipSlot, string> = {
  weapon: "Weapon",
  shield: "Shield",
  head: "Head",
  body: "Body",
  leftArm: "L Arm",
  rightArm: "R Arm",
  legs: "Legs",
  accessory1: "Accessory 1",
  accessory2: "Accessory 2",
  accessory3: "Accessory 3",
};

export function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
