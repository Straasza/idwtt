import { collectDialogues, npc } from "../../../engine/dialogueBuilder.ts";

const GOSSIP_LINES: readonly string[] = [
  "Did you hear? Servant Wei passed the **Sect Trial** and is an Outer Disciple now! So envious...",
  "...oh yeah, I heard both Elders wanted the same disciple...",
  "Old Bai gives some good advice, but you have to bribe him with something tasty first..",
  "..are they going to repair the fence behind the Supply Shed? Spirit beasts could get in..",
];

const stewardHu = npc("Steward Hu");
const chatter = npc("Servant Chatter", { cosmetic: true });
const prisonGuard = npc("Prison Guard", { cosmetic: true, appendIfSameSpeaker: false });

export const CH0_MISC_DIALOGUES = collectDialogues(
  stewardHu.beat("hu_orders", "...should be all your duties. Your seniors will cover the details."),
  chatter.dynamic("courtyard_gossip", (ctx) => {
    const prevIdx = ctx.getFlag("ch0_last_gossip_idx", -1);
    let idx = Math.floor(ctx.random() * GOSSIP_LINES.length);
    if (GOSSIP_LINES.length > 1 && idx === prevIdx) {
      idx = (idx + 1) % GOSSIP_LINES.length;
    }
    ctx.setFlag("ch0_last_gossip_idx", idx);
    return [{ kind: "speech", text: GOSSIP_LINES[idx] ?? GOSSIP_LINES[0]! }];
  }),
  prisonGuard.beat(
    "prison_guard_softlock",
    'Ah, you\'re awake. I\'ve been told you were sentenced to "soft lock", whatever that means.',
  ),
);
