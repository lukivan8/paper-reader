import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visualFence } from '../server/visual-fence.ts';

function run(input: string, size: number) {
  let out = '';
  const f = visualFence((t) => (out += t), (h) => (out += `<<${h}>>`));
  for (let i = 0; i < input.length; i += size) f.push(input.slice(i, i + size));
  f.end();
  return out;
}

test('a drawing is lifted out wherever the stream happens to be cut', () => {
  const input = 'Before\n\n```visual\n<svg>\n</svg>\n```\n\nAfter `code` and ```js\nx\n```';
  for (const size of [1, 2, 3, 7, 1000]) {
    assert.equal(run(input, size), 'Before\n\n<<<svg>\n</svg>>>\n\nAfter `code` and ```js\nx\n```');
  }
});

test('an unfinished drawing is still shown', () => assert.equal(run('A\n```visual\n<svg/>', 4), 'A\n<<<svg/>>>'));
