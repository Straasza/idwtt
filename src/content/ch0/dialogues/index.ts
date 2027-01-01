import { collectDialogues } from "../../../engine/dialogueBuilder.ts";
import { MARKET_DIALOGUES } from "./market.ts";
import { CH0_MISC_DIALOGUES } from "./misc.ts";
import { MU_DIALOGUES } from "./mu.ts";
import { OLD_BAI_DIALOGUES } from "./old_bai.ts";

export const CH0_DIALOGUES = collectDialogues(
  MU_DIALOGUES,
  OLD_BAI_DIALOGUES,
  MARKET_DIALOGUES,
  CH0_MISC_DIALOGUES,
);
