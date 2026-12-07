// What each Claude model accepts (2026-12-06), so call sites stop guessing.
// Pure and dependency-free (plain-Node tests import it).
//
// - forcedTool: tool_choice {type:'tool'|'any'} is accepted. Claude Opus 5.5,
//   Sonnet 5.5, Fable 5.1/5.2 and Mythos 5.1/5.2 return a 400 for it; call
//   them with tool_choice auto plus an instruction naming the tool, and check.
// - thinkingDefault: the model thinks adaptively unless told otherwise
//   (Haiku 5.5, Sonnet 5, Opus 5, and every 5.5 / Fable / Mythos model).
//   Thinking tokens count against max_tokens, so these calls need headroom.
// - canDisableThinking: {type:'disabled'} is accepted (not on Opus 5.5,
//   Sonnet 5.5, Fable, Mythos).
// - effort: output_config.effort is accepted (Haiku 4.5 rejects it).
// - summarizedThinking: thinking {type:'adaptive', display:'summarized'}.

export interface ClaudeCaps {
  forcedTool: boolean;
  thinkingDefault: boolean;
  canDisableThinking: boolean;
  effort: boolean;
  summarizedThinking: boolean;
}

const NO_FORCED = /^claude-(opus-5-5|sonnet-5-5|fable-5-[12]|mythos-5-[12])/;
const ADAPTIVE_DEFAULT = /^claude-(haiku-5|sonnet-5|opus-5|fable-5|mythos-5)/;
const NO_DISABLE = /^claude-(opus-5-5|sonnet-5-5|fable-5|mythos-5)/;
const NO_EFFORT = /^claude-(haiku-4-5|sonnet-4-5|opus-4-5|3)/;
const SUMMARIZED = /^claude-(haiku-5|sonnet-5|opus-5|fable-5|mythos-5|sonnet-4-6|opus-4-[678])/;

export function claudeCaps(model: string): ClaudeCaps {
  return {
    forcedTool: !NO_FORCED.test(model),
    thinkingDefault: ADAPTIVE_DEFAULT.test(model),
    canDisableThinking: !NO_DISABLE.test(model),
    effort: model.startsWith('claude-') && !NO_EFFORT.test(model),
    summarizedThinking: SUMMARIZED.test(model),
  };
}

// max_tokens that leaves room for thinking on a model that thinks by default.
export function withThinkingHeadroom(model: string, answerTokens: number): number {
  return claudeCaps(model).thinkingDefault ? Math.max(answerTokens + 6000, Math.round(answerTokens * 2.5)) : answerTokens;
}
