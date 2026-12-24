// Who thinks for a command: nobody is paid unless told so, and a reviewer may be asked apart from the director.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { thinkingFrom } from '../apps/cli/services.ts';

test('a command spends nothing by itself, and mixes IDE and API only when told which blocks ask the API', () => {
  assert.deepEqual(thinkingFrom({}), { usd: undefined, ide: undefined, api: undefined });
  assert.deepEqual(thinkingFrom({ usd: '0.5' }), { usd: 0.5, ide: undefined, api: undefined });
  assert.deepEqual(thinkingFrom({ ide: 'm', usd: '1', api: 'scene.review, asset.cast' }), { usd: 1, ide: 'm', api: ['scene.review', 'asset.cast'] });
  assert.throws(() => thinkingFrom({ ide: 'm', usd: '1' }), /--api=<block/);
  assert.throws(() => thinkingFrom({ ide: 'm', api: 'scene.review' }), /cả --ide và --usd/);
  assert.throws(() => thinkingFrom({ usd: 'nhiều' }), /phải là số tiền/);
});
