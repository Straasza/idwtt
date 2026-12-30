import { ENEMY_RANK_LABELS } from "../engine/rules.ts";
import type { EquipSlot, PageBgPreset } from "../engine/types.ts";

export const PAGE_BG_PRESETS: ReadonlyArray<{ id: PageBgPreset; label: string; hex: string }> = [
  { id: "dusty-slate", label: "Dusty Slate", hex: "#4d5d66" },
  { id: "mist", label: "Pale Mist", hex: "#cfd6d4" },
  { id: "warm-stone", label: "Warm Stone", hex: "#c8bfa8" },
  { id: "soft-paper", label: "Soft Paper", hex: "#dfd8cb" },
  { id: "jade-mist", label: "Jade Mist", hex: "#8fa39c" },
  { id: "deep-teal", label: "Deep Teal", hex: "#233e4c" },
];

export function formatInt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

export function formatStat(n: number): string {
  if (Math.abs(n) >= 100) return Math.round(n).toLocaleString("en-US");
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/** Enemy rank using strictly our 15-color Xianxia palette. */
export function formatEnemyRank(rank: number): { label: string; color: string } {
  const idx = Math.max(0, Math.min(ENEMY_RANK_LABELS.length - 1, Math.floor(rank)));
  const label = ENEMY_RANK_LABELS[idx] ?? "???";
  let color = "#663524"; // walnut
  if (rank > 4 && rank <= 10) color = "#3d757a"; // deep jade
  else if (rank > 10 && rank <= 16) color = "#9e632f"; // bronze
  else if (rank > 16) color = "#8c2a37"; // cinnabar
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
  accessory1: "Accessory",
  accessory2: "Accessory",
  accessory3: "Accessory",
};

export function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
