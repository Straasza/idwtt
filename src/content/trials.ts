import type { TrialDef } from "../engine/types.ts";

/**
 * Deterministic tiered Trials (Outer Disciple Application, Qi Sensing Assessment,
 * Foundation Establishment Breakthrough, etc.).
 *
 * Trials use zero RNG: optional checklist `factors` add deterministic completion %
 * toward `minPassPct` and higher reward/grade `tiers` (`cumulative` or `grade`).
 * Populated as Chapter 1+ progression milestones are authored.
 */
export const TRIAL_DEFS: TrialDef[] = [];
