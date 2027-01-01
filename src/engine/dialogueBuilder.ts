import type {
  DialogueChoiceDef,
  DialogueDef,
  DialogueLine,
  DialogueVariant,
  EffectBlock,
  EngineContext,
  Requirement,
  RequirementSpec,
} from "./types.ts";

export type LineInput = string | DialogueLine;

export type GreetingInput =
  | LineInput
  | LineInput[]
  | readonly [Requirement, LineInput | LineInput[]];

export interface InlineReplySpec {
  /** Optional explicit child DialogueDef ID (auto-generated as `${parentId}__${optId}` if omitted). */
  id?: string;
  lines?: LineInput | LineInput[];
  dynamicLines?: (ctx: EngineContext) => DialogueLine[];
  canEnd?: boolean;
  appendIfSameSpeaker?: boolean;
  cosmetic?: boolean;
  options?: OptionInput[];
}

export interface OptionInput {
  id: string;
  label: string;
  tone?: "default" | "danger";
  showWhen?: Requirement;
  hideWhen?: Requirement;
  require?: RequirementSpec[];
  effects?: EffectBlock;
  /** Inline reply beat auto-compiled into a child DialogueDef and linked via `effects.openDialogue`. */
  reply?: string | LineInput[] | InlineReplySpec;
  action?: (ctx: EngineContext) => void;
}

export interface BeatOptions {
  canEnd?: boolean;
  appendIfSameSpeaker?: boolean;
  cosmetic?: boolean;
  options?: OptionInput[];
}

export interface HubConfig {
  greetings: readonly GreetingInput[];
  options?: OptionInput[];
  canEnd?: boolean;
  appendIfSameSpeaker?: boolean;
  cosmetic?: boolean;
}

/** Shorthand for a narration/action line (rendered as `*text*`). */
export function nar(text: string): DialogueLine {
  return { kind: "narration", text };
}

/** Shorthand for a mixed verbatim line (e.g. `"huh?" *glug* "ah.."`). */
export function mixed(text: string): DialogueLine {
  return { kind: "mixed", text };
}

function normalizeLines(input: LineInput | LineInput[]): DialogueLine[] {
  const arr = Array.isArray(input) ? input : [input];
  return arr.map((item) => (typeof item === "string" ? { kind: "speech", text: item } : item));
}

function isConditionalGreeting(
  g: GreetingInput,
): g is readonly [Requirement, LineInput | LineInput[]] {
  return Array.isArray(g) && g.length === 2 && typeof g[0] === "object" && g[0] !== null &&
    "kind" in g[0] && g[0].kind !== "speech" && g[0].kind !== "narration" && g[0].kind !== "mixed";
}

function compileOptions(
  parentId: string,
  speaker: string | ((ctx: EngineContext) => string),
  parentDefaults: { cosmetic?: boolean; canEnd?: boolean; graphSpeaker?: string },
  optionInputs: OptionInput[] | undefined,
  extraDefs: DialogueDef[],
): DialogueChoiceDef[] | undefined {
  if (!optionInputs || optionInputs.length === 0) return undefined;

  return optionInputs.map((opt) => {
    let effects: EffectBlock | undefined = opt.effects ? { ...opt.effects } : undefined;

    if (opt.reply !== undefined) {
      const replySpec: InlineReplySpec =
        typeof opt.reply === "string" || Array.isArray(opt.reply)
          ? { lines: opt.reply }
          : opt.reply;

      const childId = replySpec.id ?? `${parentId}__${opt.id}`;
      const childCosmetic = replySpec.cosmetic ?? parentDefaults.cosmetic;
      const childCanEnd = replySpec.canEnd ?? parentDefaults.canEnd ?? true;
      const childOptions = compileOptions(
        childId,
        speaker,
        { cosmetic: childCosmetic, canEnd: childCanEnd, graphSpeaker: parentDefaults.graphSpeaker },
        replySpec.options,
        extraDefs,
      );

      const childDef: DialogueDef = {
        id: childId,
        speaker,
        ...(parentDefaults.graphSpeaker ? { graphSpeaker: parentDefaults.graphSpeaker } : {}),
        canEnd: childCanEnd,
        appendIfSameSpeaker: replySpec.appendIfSameSpeaker ?? true,
        ...(childCosmetic ? { cosmetic: true } : {}),
        ...(replySpec.dynamicLines
          ? { dynamicLines: replySpec.dynamicLines }
          : replySpec.lines !== undefined
          ? { lines: normalizeLines(replySpec.lines) }
          : {}),
        ...(childOptions ? { options: childOptions } : {}),
      };
      extraDefs.push(childDef);
      effects = { ...effects, openDialogue: childId };
    }

    return {
      id: opt.id,
      label: opt.label,
      ...(opt.tone ? { tone: opt.tone } : {}),
      ...(opt.showWhen ? { showWhen: opt.showWhen } : {}),
      ...(opt.hideWhen ? { hideWhen: opt.hideWhen } : {}),
      ...(opt.require ? { require: opt.require } : {}),
      ...(effects ? { effects } : {}),
      ...(opt.action ? { action: opt.action } : {}),
    };
  });
}

/**
 * Compact per-NPC builder that compiles concise prose + inline option replies
 * into flat registered `DialogueDef[]` entries for the engine, verifier, and graph.
 */
export function npc(
  speaker: string | ((ctx: EngineContext) => string),
  defaults: {
    graphSpeaker?: string;
    cosmetic?: boolean;
    canEnd?: boolean;
    appendIfSameSpeaker?: boolean;
  } = {},
) {
  return {
    /** Single-beat dialogue (with optional branching options & inline replies). */
    beat(id: string, lines: LineInput | LineInput[], opts: BeatOptions = {}): DialogueDef[] {
      const extra: DialogueDef[] = [];
      const cosmetic = opts.cosmetic ?? defaults.cosmetic;
      const canEnd = opts.canEnd ?? defaults.canEnd ?? true;
      const options = compileOptions(
        id,
        speaker,
        { cosmetic, canEnd, graphSpeaker: defaults.graphSpeaker },
        opts.options,
        extra,
      );
      const def: DialogueDef = {
        id,
        speaker,
        ...(defaults.graphSpeaker ? { graphSpeaker: defaults.graphSpeaker } : {}),
        canEnd,
        ...(opts.appendIfSameSpeaker !== undefined
          ? { appendIfSameSpeaker: opts.appendIfSameSpeaker }
          : defaults.appendIfSameSpeaker !== undefined
          ? { appendIfSameSpeaker: defaults.appendIfSameSpeaker }
          : {}),
        ...(cosmetic ? { cosmetic: true } : {}),
        lines: normalizeLines(lines),
        ...(options ? { options } : {}),
      };
      return [def, ...extra];
    },

    /** Repeatable NPC conversation hub with state-gated greetings & inline option replies. */
    hub(id: string, cfg: HubConfig): DialogueDef[] {
      const extra: DialogueDef[] = [];
      const cosmetic = cfg.cosmetic ?? defaults.cosmetic;
      const canEnd = cfg.canEnd ?? defaults.canEnd ?? true;
      const options = compileOptions(
        id,
        speaker,
        { cosmetic, canEnd, graphSpeaker: defaults.graphSpeaker },
        cfg.options,
        extra,
      );
      const variants: DialogueVariant[] = cfg.greetings.map((g) => {
        if (isConditionalGreeting(g)) {
          return { when: g[0], lines: normalizeLines(g[1]) };
        }
        return { lines: normalizeLines(g) };
      });
      const def: DialogueDef = {
        id,
        speaker,
        ...(defaults.graphSpeaker ? { graphSpeaker: defaults.graphSpeaker } : {}),
        canEnd,
        appendIfSameSpeaker: cfg.appendIfSameSpeaker ?? defaults.appendIfSameSpeaker ?? false,
        ...(cosmetic ? { cosmetic: true } : {}),
        variants,
        ...(options ? { options } : {}),
      };
      return [def, ...extra];
    },

    /** Dynamic line-generating dialogue (e.g., seeded random gossip or contextual hints). */
    dynamic(
      id: string,
      dynamicLines: (ctx: EngineContext) => DialogueLine[],
      opts: BeatOptions = {},
    ): DialogueDef[] {
      const extra: DialogueDef[] = [];
      const cosmetic = opts.cosmetic ?? defaults.cosmetic;
      const canEnd = opts.canEnd ?? defaults.canEnd ?? true;
      const options = compileOptions(
        id,
        speaker,
        { cosmetic, canEnd, graphSpeaker: defaults.graphSpeaker },
        opts.options,
        extra,
      );
      const def: DialogueDef = {
        id,
        speaker,
        ...(defaults.graphSpeaker ? { graphSpeaker: defaults.graphSpeaker } : {}),
        canEnd,
        ...(opts.appendIfSameSpeaker !== undefined
          ? { appendIfSameSpeaker: opts.appendIfSameSpeaker }
          : defaults.appendIfSameSpeaker !== undefined
          ? { appendIfSameSpeaker: defaults.appendIfSameSpeaker }
          : {}),
        ...(cosmetic ? { cosmetic: true } : {}),
        dynamicLines,
        ...(options ? { options } : {}),
      };
      return [def, ...extra];
    },
  };
}

/** Flattens dialogue definitions emitted by `npc()` helpers into a single `DialogueDef[]`. */
export function collectDialogues(...groups: ReadonlyArray<DialogueDef | DialogueDef[]>): DialogueDef[] {
  return groups.flat();
}
