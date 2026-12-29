import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

process.env.AGENT_COMMAND = fileURLToPath(new URL('./fake-agent.mjs', import.meta.url));
const { askAcp, checkAcp, stopAcp } = await import('../server/acp.ts');

const cwd = process.cwd();
async function ask(markId: number) {
  let text = '';
  await askAcp({ agent: 'custom', model: 'large', cwd, markId, followUp: 'follow', full: 'full' }, { text: (t) => (text += t), tool: () => {} });
  return JSON.parse(text);
}

test('a check reports the models on offer', async () => {
  const r = await checkAcp('custom', null, cwd);
  assert.deepEqual([r.ok, r.model, r.models.map((m) => m.id)], [true, 'small', ['small', 'large']]);
});

test('runs read-only with the chosen model; lookups allowed, commands refused', async () => {
  const r = await ask(1);
  assert.deepEqual([r.mode, r.model, r.execute, r.search], ['read-only', 'large', 'no', 'yes']);
});

test('full context once per mark, then only the follow-up in the same session', async () => {
  const first = await ask(2);
  const second = await ask(2);
  const other = await ask(3);
  assert.deepEqual([first.got, second.got, other.got], ['full', 'follow', 'full']);
  assert.equal(second.session, first.session);
  assert.notEqual(other.session, first.session);
});

test('a restarted agent gets the full context again', async () => {
  await ask(4);
  await stopAcp();
  const again = await ask(4);
  await stopAcp(); // or the agent would keep this process alive
  assert.equal(again.got, 'full');
});
