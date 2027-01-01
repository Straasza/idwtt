import { collectDialogues, npc } from "../../engine/dialogueBuilder.ts";

const kael = npc("Master Kael");

export const SANDBOX_DIALOGUES = collectDialogues(
  kael.beat(
    "kael_intro",
    "Two dummies. That is all I ask before noon. Don't make me fetch the cold bucket.",
  ),
);
