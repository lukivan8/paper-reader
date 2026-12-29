import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import assert from 'node:assert/strict';
import { mkdtempSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { z } from 'zod';

// A stand-in for Notion's MCP server: sign-in, one-hour tokens and the tools the app calls.
const calls: { name: string; args: any }[] = [];
let token = '';
let issued = 0;
const id = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
let made = 0;
const gone = new Set<string>();
const fake = createServer(async (req, res) => {
  const url = new URL(req.url!, base);
  const json = (body: unknown, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  if (url.pathname.startsWith('/.well-known/oauth-protected-resource')) return json({ resource: `${base}/mcp`, authorization_servers: [base] });
  if (url.pathname.startsWith('/.well-known/'))
    return json({ issuer: base, authorization_endpoint: `${base}/authorize`, token_endpoint: `${base}/token`, registration_endpoint: `${base}/register`, response_types_supported: ['code'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'] });
  let body = '';
  for await (const chunk of req) body += chunk;
  if (url.pathname === '/register') return json({ ...JSON.parse(body), client_id: 'app' }, 201);
  if (url.pathname === '/token') {
    token = `t${++issued}`;
    return json({ access_token: token, token_type: 'bearer', refresh_token: `r${issued}`, expires_in: 3600 });
  }
  if (req.headers.authorization !== `Bearer ${token}`) return json({}, 401);
  const server = new McpServer({ name: 'fake-notion', version: '1' });
  const reply = (name: string, answer: (args: any) => string) =>
    server.registerTool(name, { inputSchema: z.looseObject({}) }, async (args: any) => {
      calls.push({ name, args });
      const text = answer(args);
      return { content: [{ type: 'text', text }], isError: text === 'gone' };
    });
  reply('notion-create-database', () => `<data-source url="collection://${id(++made)}">`);
  reply('notion-create-pages', () => JSON.stringify({ pages: [{ url: `https://www.notion.so/${id(++made)}` }] }));
  reply('notion-fetch', (a) => (gone.has(a.id) ? 'gone' : 'here'));
  reply('notion-update-page', () => 'ok');
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  await server.connect(transport);
  await transport.handleRequest(req, res, body ? JSON.parse(body) : undefined);
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${(fake.address() as any).port}`;
after(() => fake.close());

const DATA_DIR = mkdtempSync(join(tmpdir(), 'paper-reader-'));
Object.assign(process.env, { DATA_DIR, NOTION_MCP_URL: `${base}/mcp`, PORT: '8377' });
const { startNotion, finishNotion, notionReady, saveToNotion, conversation, disconnectNotion } = await import('../server/notion.ts');
const { settings } = await import('../server/settings.ts');

const paper = { id: '2305.18290', title: 'DPO', status: 'reading', notion_url: null } as any;
const mark = { id: 7, passage: 'reward function', section: '1 Introduction', notion_url: null } as any;
const digest = { concept: 'Reward function', explanation: 'A score.', follow_up: 'nonsense' };
const names = () => calls.splice(0).map((c) => c.name);

test('sign-in returns to https or this computer, and only with the right state', async () => {
  const page = new URL(await startNotion('https://my.tailnet.ts.net'));
  assert.equal(page.searchParams.get('redirect_uri'), 'https://my.tailnet.ts.net/api/setup/notion/callback');
  const local = new URL(await startNotion('http://192.168.1.5:8377'));
  assert.equal(local.searchParams.get('redirect_uri'), 'http://localhost:8377/api/setup/notion/callback');
  await assert.rejects(finishNotion('someone-else', 'code'), /unknown-state/);
  assert.equal(notionReady(), false);

  await finishNotion(local.searchParams.get('state')!, 'code');
  assert.equal(notionReady(), true);
  assert.deepEqual(settings().notion, { papers: id(1), lookups: id(2) });
  assert.match(calls[1].args.schema, new RegExp(`RELATION\\('${id(1)}'`));
  assert.equal(statSync(`${DATA_DIR}/notion-auth.json`).mode & 0o777, 0o600);
  calls.length = 0;
});

test('saves the paper and the conversation, linked together', async () => {
  const saved = await saveToNotion(paper, mark, digest, 'talk');
  assert.deepEqual(saved, { paperUrl: `https://www.notion.so/${id(3)}`, lookupUrl: `https://www.notion.so/${id(4)}` });
  const page = calls[1].args;
  assert.equal(page.parent.data_source_id, id(2));
  assert.deepEqual(page.pages[0].properties.Paper, [saved.paperUrl]);
  assert.equal(page.pages[0].properties['Follow-up'], 'understood');
  assert.equal(page.pages[0].content, 'talk');
  calls.length = 0;
});

test('an expired token is refreshed; saving again updates the same page', async () => {
  token = 'expired';
  const urls = { paper: 'https://www.notion.so/p', mark: 'https://www.notion.so/m' };
  const saved = await saveToNotion({ ...paper, notion_url: urls.paper }, { ...mark, notion_url: urls.mark }, digest, 'more');
  assert.deepEqual(saved, { paperUrl: urls.paper, lookupUrl: urls.mark });
  assert.deepEqual(names(), ['notion-fetch', 'notion-fetch', 'notion-update-page', 'notion-update-page']);
});

test('a page deleted in Notion is made again', async () => {
  gone.add('https://www.notion.so/m');
  const saved = await saveToNotion({ ...paper, notion_url: 'https://www.notion.so/p' }, { ...mark, notion_url: 'https://www.notion.so/m' }, digest, 'more');
  assert.notEqual(saved.lookupUrl, 'https://www.notion.so/m');
  calls.length = 0;
});

test('reconnecting keeps using the same databases', async () => {
  disconnectNotion();
  assert.equal(notionReady(), false);
  const page = new URL(await startNotion(undefined));
  await finishNotion(page.searchParams.get('state')!, 'code');
  assert.deepEqual(names(), ['notion-fetch', 'notion-fetch']);
  assert.equal(notionReady(), true);
});

test('a conversation reads well in Notion', () => {
  const words = { next: 'Next?', explain: 'Explain.', drawing: '(drawing)' };
  const said = [
    { role: 'user', text: '' },
    { role: 'assistant', text: 'Here $x^2$ costs \\$5.\n\n[[visual:0]]\n\n$$y$$' },
    { role: 'user', text: '[[next]]' },
  ] as any;
  assert.equal(conversation(said, words, '[[next]]'), '> **Explain.**\n\nHere $`x^2`$ costs \\$5.\n\n*(drawing)*\n\n$$\ny\n$$\n\n> **Next?**');
});
