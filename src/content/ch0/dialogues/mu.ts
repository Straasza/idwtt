import { collectDialogues, nar, npc } from "../../../engine/dialogueBuilder.ts";
import { req } from "../../../engine/requirements.ts";

const mu = npc("Senior Servant Mu");

export const MU_DIALOGUES = collectDialogues(
  // Prologue onboarding beats
  mu.beat(
    "mu_intro",
    [
      "Dozing off on your first orders? Sect standards have truly fallen. Come, we'll put you to work regardless.",
      nar("Senior Servant Mu turns toward the yard, expecting you to follow."),
    ],
    { canEnd: false },
  ),
  mu.beat("mu_broomstick", "Let's have you tidy up the courtyard--use this broomstick.", {
    canEnd: false,
  }),
  mu.beat("mu_bored", "Bored already? Well, let's move on.", { canEnd: false }),
  mu.beat(
    "mu_quarters",
    "Here's where you'll stay. Now, let me know when you're done tidying the courtyard - I have more work for you.",
  ),

  // Servant Labor Hall hub (greetings + quest turn-in with inline reply)
  mu.hub("mu_labor_hall", {
    greetings: [
      [req.questReady("tidy_courtyard"), "Back from the courtyard already? Let's hear it."],
      [
        req.questActive("tidy_courtyard"),
        "The courtyard isn't finished yet. Come back once you've swept it clean.",
      ],
      [
        req.questActive("fasting_pills_delivery"),
        "Apothecary Duan has a stall in the Mortal Market, just past the Courtyard. See what's holding up our fasting pills.",
      ],
      "Keep up the pace and you might actually last a month here.",
    ],
    options: [
      {
        id: "turn_in_tidy_courtyard",
        label: "I finished sweeping the courtyard.",
        showWhen: req.questReady("tidy_courtyard"),
        effects: {
          completeQuest: "tidy_courtyard",
          startQuest: "fasting_pills_delivery",
        },
        reply: {
          id: "mu_fasting_pills",
          lines:
            "Great work. Next, our last delivery of fasting pills is running late. Can you check on Apothecary Duan in the market?",
        },
      },
    ],
  }),

  // Broomstick defiance Easter egg (pre-sweep 3)
  mu.beat("mu_defiance", "...throwing the broomstick away? Are you defying sect orders?", {
    canEnd: false,
    options: [
      {
        id: "defy_yes",
        label: "YES",
        tone: "danger",
        effects: { closeDialogue: true, moveToScene: "ch0_thwack" },
        action: (ctx) => {
          ctx.setFlag("ch0_defiance_pending", false);
          ctx.cancelTask();
        },
      },
      {
        id: "defy_no",
        label: "NO",
        effects: { giveItems: [{ itemId: "broomstick", amount: 1 }] },
        reply: {
          id: "mu_defiance_return",
          lines: "Then hold onto it properly.",
          canEnd: false,
        },
        action: (ctx) => ctx.setFlag("ch0_defiance_pending", false),
      },
    ],
  }),
);
