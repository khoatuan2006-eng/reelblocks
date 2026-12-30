// Who thinks for a command: nobody is paid unless told so, and a reviewer may be asked apart from the director.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isForIde, thinkingFrom } from '../apps/cli/services.ts';

test('a command spends nothing by itself, and names API blocks only when it has both an IDE and money', () => {
  const none = { usd: undefined, ide: undefined, called: undefined, api: undefined };
  assert.deepEqual(thinkingFrom({}), none);
  assert.deepEqual(thinkingFrom({ usd: '0.5' }), { ...none, usd: 0.5 });
  assert.deepEqual(thinkingFrom({ ide: 'm', usd: '1', api: 'scene.review, asset.cast' }), { ...none, usd: 1, ide: 'm', api: ['scene.review', 'asset.cast'] });
  assert.deepEqual(thinkingFrom({ ide: 'm', usd: '1' }), { ...none, usd: 1, ide: 'm' });
  assert.deepEqual(thinkingFrom({ agy: 'm', usd: '1' }), { ...none, usd: 1, ide: 'm', called: 'Antigravity' });
  assert.deepEqual(thinkingFrom({ claude: 'm' }), { ...none, ide: 'm', called: 'Claude' });
  assert.throws(() => thinkingFrom({ agy: 'm', claude: 'm' }), /Chọn một/);
  assert.throws(() => thinkingFrom({ agy: 'm', ide: 'm' }), /Chọn một/);
  assert.throws(() => thinkingFrom({ ide: 'm', api: 'scene.review' }), /cả --usd và --ide/);
  assert.throws(() => thinkingFrom({ usd: 'nhiều' }), /phải là số tiền/);
});

test('with both an IDE and money, the IDE does the blocks set apart for it, unless the command says otherwise', () => {
  const all = ['story.facts', 'scene.direct', 'scene.review'], forIde = ['scene.direct', 'scene.review'];
  const done = (values: Parameters<typeof thinkingFrom>[0]) => all.filter(b => isForIde(b, thinkingFrom(values), forIde));
  assert.deepEqual(done({}), []);
  assert.deepEqual(done({ usd: '1' }), []);
  assert.deepEqual(done({ ide: 'm' }), all);
  assert.deepEqual(done({ ide: 'm', usd: '1' }), forIde);
  assert.deepEqual(done({ ide: 'm', usd: '1', api: 'scene.review' }), ['story.facts', 'scene.direct']);
});
