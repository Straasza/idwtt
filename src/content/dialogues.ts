import { collectDialogues } from "../engine/dialogueBuilder.ts";
import { CH0_DIALOGUES } from "./ch0/dialogues/index.ts";
import { SANDBOX_DIALOGUES } from "./sandbox/dialogues.ts";

/**
 * Assembles all chapter & sandbox dialogues into one flat list for ContentPack.dialogues.
 * Add new chapters under `src/content/ch1/dialogues/`, `ch2/dialogues/`, etc.
 */
export const DIALOGUE_DEFS = collectDialogues(
  CH0_DIALOGUES,
  SANDBOX_DIALOGUES,
);
