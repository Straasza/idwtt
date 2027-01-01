import { collectDialogues, mixed, nar, npc } from "../../../engine/dialogueBuilder.ts";
import { req } from "../../../engine/requirements.ts";
import type { EngineContext } from "../../../engine/types.ts";

function getOldBaiHint(_ctx: EngineContext): string {
  return "Hmm.. have you talked to the other servants yet? Go and introduce yourself in the Courtyard.";
}

const KNOWS_OLD_BAI = req.dialogueSeen("mu_about_old_bai");

const oldBai = npc(
  (ctx) => (ctx.evaluateRequirement(KNOWS_OLD_BAI) ? "Old Bai" : "Drunk Old Man"),
  { graphSpeaker: "Old Bai", cosmetic: true },
);

export const OLD_BAI_DIALOGUES = collectDialogues(
  oldBai.hub("old_bai", {
    greetings: [
      [
        KNOWS_OLD_BAI,
        [
          nar("Old Bai is hunched over, nodding off."),
          "...zzz.. just a cup..",
        ],
      ],
      [
        nar("The drunk old man is hunched over, nodding off."),
        "...zzz.. just a cup..",
      ],
    ],
    options: [
      {
        id: "give_plum_wine",
        label: "*Give 1x Plum Wine*",
        showWhen: req.hasItem("plum_wine", 1),
        effects: { removeItems: [{ itemId: "plum_wine", amount: 1 }] },
        reply: {
          id: "old_bai_hint",
          dynamicLines: (ctx) => [
            mixed('"huh?" *glug* "ah.."'),
            { kind: "speech", text: getOldBaiHint(ctx) },
          ],
        },
      },
    ],
  }),
);
