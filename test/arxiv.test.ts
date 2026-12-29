import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { fetchPaper, parseArxivId } from '../server/arxiv.ts';

const real = globalThis.fetch;
afterEach(() => void (globalThis.fetch = real));

const page = `<html><body><article class="ltx_document"><h1 class="ltx_title_document">T</h1>
<p onclick="x()">Hi <a href="javascript:x()">a</a><script>x()</script></p><img src="1.png"></article></body></html>`;

function answer(reply: (url: string) => Response) {
  globalThis.fetch = (async (url: string) => {
    const res = reply(url);
    Object.defineProperty(res, 'url', { value: url });
    return res;
  }) as typeof fetch;
}

test('falls back to ar5iv when arXiv cannot be reached, and strips scripts', async () => {
  answer((url) => {
    if (url.startsWith('https://arxiv.org')) throw new Error('timeout');
    return new Response(page);
  });
  const p = await fetchPaper('2305.18290');
  assert.equal(p.title, 'T');
  assert.doesNotMatch(p.html, /script|onclick/);
  assert.match(p.html, /src="https:\/\/ar5iv\.labs\.arxiv\.org\/html\/1\.png"/);
});

test('tells "no HTML version" apart from "could not reach arXiv"', async () => {
  answer(() => new Response('', { status: 404 }));
  await assert.rejects(fetchPaper('2305.18290'), /no-html/);
  answer(() => {
    throw new Error('timeout');
  });
  await assert.rejects(fetchPaper('2305.18290'), /timeout/);
});

test('reads IDs from links, versions and old-style names', () => {
  assert.equal(parseArxivId('https://arxiv.org/pdf/2305.18290v3'), '2305.18290');
  assert.equal(parseArxivId('https://arxiv.org/abs/hep-th/9901001'), 'hep-th/9901001');
  assert.equal(parseArxivId('hello'), null);
});
