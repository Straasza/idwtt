import { collectDialogues, npc } from "../../../engine/dialogueBuilder.ts";
import { req } from "../../../engine/requirements.ts";

const po = npc("Shopkeeper Po", { cosmetic: true, appendIfSameSpeaker: false });
const duan = npc("Apothecary Duan", { appendIfSameSpeaker: false });

export const MARKET_DIALOGUES = collectDialogues(
  po.beat("po_shop", "Welcome, welcome! Feel free to browse, but try not to carouse!"),

  duan.beat("duan_shop", "Greetings, anything you need?", {
    options: [
      {
        id: "pickup_fasting_pills",
        label: "I'm here to pick up the fasting pills.",
        showWhen: req.all(
          req.questActive("fasting_pills_delivery"),
          req.not(req.hasItem("crate_fasting_pills", 1)),
        ),
        effects: {
          giveItems: [{ itemId: "crate_fasting_pills", amount: 1 }],
        },
        reply: {
          id: "duan_give_crate",
          lines:
            "Ah, Senior Servant Mu's order! Here's the sealed crate--please take it straight back to the Servant Labor Hall.",
        },
      },
    ],
  }),
);
