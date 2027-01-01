import { collectDialogues, mixed, nar, npc } from "../../../engine/dialogueBuilder.ts";
import { req } from "../../../engine/requirements.ts";
import type { EngineContext } from "../../../engine/types.ts";

function getOldBaiHint(_ctx: EngineContext): string {
  return "Hmm.. have you talked to the other servants yet? Go and introduce yourself in the Courtyard.";
}

const oldBai = npc("Old Bai", { cosmetic: true });

export const OLD_BAI_DIALOGUES = collectDialogues(
  oldBai.beat(
    "old_bai",
    [
      nar("Old Bai is hunched over, nodding off."),
      "...zzz.. just a cup..",
    ],
    {
      appendIfSameSpeaker: false,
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
    },
  ),
);
