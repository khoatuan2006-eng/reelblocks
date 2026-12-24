import { defineBlock } from '#core';
import { StoryFacts, StorySource } from '#contracts';
import { openBench } from './bench.ts';
import { problemsIn } from './check.ts';
import { StoryDraft } from './draft.ts';
import { factsFrom } from './finish.ts';
import { role } from './role.ts';
import { numbered, sentencesOf } from './source.ts';

/** BLUEPRINT 19.4. Divides a story into scenes and beats, and lists what each one must show and what needs a picture. */
export default defineBlock({
  id: 'story.facts',
  version: 2,
  kind: 'agent',
  executors: ['api', 'ide'],
  input: { source: StorySource },
  output: { story: StoryFacts },
  tools: [],
  budget: { calls: 12, usd: 0.6, minutes: 12 },
  role,
  draft: StoryDraft,
  bench: ({ source }, _desk, earlier) => openBench(sentencesOf(source.text), earlier),
  brief: ({ source }) => [{ text: `Truyện: ${source.title}\n\n${numbered(sentencesOf(source.text))}` }],
  check: ({ source }, draft) => problemsIn(sentencesOf(source.text), draft),
  finish: ({ source }, draft) => ({ story: factsFrom(sentencesOf(source.text), draft) }),
});
