import { defineBlock } from '#core';
import { StoryFacts, StorySource } from '#contracts';
import { problemsIn } from './check.ts';
import { StoryDraft } from './draft.ts';
import { factsFrom } from './finish.ts';
import { role } from './role.ts';
import { numbered, sentencesOf } from './source.ts';

/** BLUEPRINT 19.4. Divides a story into scenes and beats, and lists what each one must show and what needs a picture. */
export default defineBlock({
  id: 'story.facts',
  version: 1,
  kind: 'agent',
  executors: ['api', 'ide'],
  input: { source: StorySource },
  output: { story: StoryFacts },
  tools: [],
  budget: { calls: 4, usd: 0.4, minutes: 10 },
  role,
  draft: StoryDraft,
  brief: ({ source }) => [{ text: `Truyện: ${source.title}\n\n${numbered(sentencesOf(source.text))}` }],
  check: ({ source }, draft) => problemsIn(sentencesOf(source.text), draft),
  finish: ({ source }, draft) => ({ story: factsFrom(sentencesOf(source.text), draft) }),
});
