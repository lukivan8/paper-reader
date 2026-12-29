// Saves conversations to the reader's Notion. The app connects to Notion's hosted
// MCP server itself (one "Allow" in the browser), so it works with every agent, and
// the agent, which reads untrusted papers, never gets access to the workspace.
import { auth, type OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { OAuthClientInformationMixed, OAuthTokens } from '@modelcontextprotocol/sdk/shared/auth.js';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { DATA_DIR, NOTION_MCP_URL, PORT, PUBLIC_URL } from './config.ts';
import type { MarkRow, MessageRow, PaperRow } from './db.ts';
import { settings, updateSettings } from './settings.ts';

const FILE = `${DATA_DIR}/notion-auth.json`;
const CALLBACK = '/api/setup/notion/callback';

type Stored = { redirect?: string; client?: OAuthClientInformationMixed; tokens?: OAuthTokens };
const stored = (): Stored => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {});
function store(next: Stored) {
  writeFileSync(`${FILE}.tmp`, JSON.stringify(next), { mode: 0o600 });
  renameSync(`${FILE}.tmp`, FILE);
}

/** A sign-in that has been started and not finished. Kept apart so a working connection survives a cancelled one. */
let pending: { state: string; verifier: string; url: string; data: Stored } | null = null;

function provider(signIn: typeof pending): OAuthClientProvider {
  const read = () => signIn?.data ?? stored();
  const write = (change: Stored) => {
    if (signIn) Object.assign(signIn.data, change);
    else store({ ...stored(), ...change });
  };
  return {
    get redirectUrl() {
      return read().redirect;
    },
    get clientMetadata() {
      return {
        client_name: 'Paper Reader',
        redirect_uris: [read().redirect ?? ''],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      };
    },
    state: () => signIn?.state ?? '',
    clientInformation: () => read().client,
    saveClientInformation: (client) => write({ client }),
    tokens: () => read().tokens,
    saveTokens: (tokens) => write({ tokens }),
    redirectToAuthorization: (url) => {
      if (!signIn) throw new Error('notion-reconnect');
      signIn.url = url.href;
    },
    saveCodeVerifier: (v) => {
      if (signIn) signIn.verifier = v;
    },
    codeVerifier: () => signIn?.verifier ?? '',
  };
}

export const notionConnected = () => Boolean(stored().tokens);
export const notionReady = () => notionConnected() && settings().notion !== null;

/** Returns the Notion page where the reader allows access. `origin` is where they opened the app. */
export async function startNotion(origin: string | undefined) {
  // Notion only sends people back to https or to this same computer.
  const base = origin?.startsWith('https://') ? origin : `http://localhost:${PORT}`;
  const signIn = { state: randomBytes(24).toString('base64url'), verifier: '', url: '', data: { redirect: base + CALLBACK } as Stored };
  await auth(provider(signIn), { serverUrl: NOTION_MCP_URL });
  pending = signIn;
  return signIn.url;
}

export async function finishNotion(state: string, code: string) {
  const signIn = pending;
  if (!signIn || signIn.state !== state) throw new Error('unknown-state');
  pending = null;
  await auth(provider(signIn), { serverUrl: NOTION_MCP_URL, authorizationCode: code });
  store(signIn.data);
  await prepareDatabases();
}

/** Forgets the sign-in. The databases stay in Notion and are used again after reconnecting. */
export const disconnectNotion = () => rmSync(FILE, { force: true });

// ---------------------------------------------------------------------------

type Call = (name: string, args: Record<string, unknown>) => Promise<string>;

// One at a time: parallel calls could both use the same one-time refresh token.
let queue: Promise<unknown> = Promise.resolve();
function withNotion<T>(work: (call: Call) => Promise<T>): Promise<T> {
  const turn = queue.then(async () => {
    if (!notionConnected()) throw new Error('notion-reconnect');
    const client = new Client({ name: 'paper-reader', version: '0.1.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(NOTION_MCP_URL), { authProvider: provider(null) }));
    try {
      return await work(async (name, args) => {
        const r = await client.callTool({ name, arguments: args }, undefined, { timeout: 90_000 });
        const text = (r.content as { type: string; text?: string }[]).map((c) => c.text ?? '').join('\n');
        if (r.isError) throw new Error(`${name}: ${text.slice(0, 500)}`);
        return text;
      });
    } finally {
      await client.close().catch(() => {});
    }
  });
  queue = turn.catch(() => {});
  return turn;
}

const PAPERS = `CREATE TABLE ("Title" TITLE, "arXiv ID" RICH_TEXT, "URL" URL, "Status" SELECT('to read':gray, 'reading':blue, 'done':green))`;
const lookupsSchema = (papers: string) =>
  `CREATE TABLE ("Concept" TITLE, "Passage" RICH_TEXT, "Prior knowledge" RICH_TEXT, "Explanation" RICH_TEXT, "Prior work" RICH_TEXT, "Paper" RELATION('${papers}', DUAL 'Lookups'), "Tags" RICH_TEXT, "Follow-up" SELECT('understood':green, 'still unclear':red, 'read next':blue), "Section" RICH_TEXT, "Reader link" URL)`;

export const dataSourceId = (text: string) => text.match(/collection:\/\/([0-9a-f-]{32,36})/i)?.[1];
export const pageUrl = (text: string) => text.match(/https:\/\/(?:www\.|app\.)?notion\.(?:so|com)\/[^\s"'<>)\\]+/)?.[0];

/** Two private databases in the reader's workspace, unless ones they already have still open. */
export const prepareDatabases = () =>
  withNotion(async (call) => {
    const have = settings().notion;
    if (have) {
      const open = await Promise.all([have.papers, have.lookups].map((id) => call('notion-fetch', { id: `collection://${id}` }))).catch(() => null);
      if (open) return;
    }
    const make = async (title: string, schema: string) => {
      const id = dataSourceId(await call('notion-create-database', { title, schema }));
      if (!id) throw new Error('create-failed');
      return id;
    };
    const papers = await make('Papers', PAPERS);
    updateSettings({ notion: { papers, lookups: await make('Lookups', lookupsSchema(papers)) } });
  });

// ---------------------------------------------------------------------------

export type Digest = {
  concept: string;
  prior_knowledge?: string;
  explanation: string;
  prior_work?: string;
  tags?: string;
  follow_up?: string;
};

/** Notion writes inline formulas as $`x`$ and displayed ones with $$ on lines of their own. */
const notionMath = (text: string) =>
  text
    .split(/(\$\$[\s\S]+?\$\$)/)
    .map((part, i) =>
      i % 2 === 1
        ? `\n$$\n${part.slice(2, -2).trim()}\n$$\n`
        : part.replace(/(?<![\\$])\$([^$\n`]+)\$/g, (_, formula) => `$\`${formula}\`$`),
    )
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** The conversation itself, as Notion Markdown. */
export function conversation(history: Pick<MessageRow, 'role' | 'text'>[], words: { next: string; explain: string; drawing: string }, readNext: string) {
  return history
    .map((m) => {
      if (m.role === 'assistant') return notionMath(m.text.replace(/\[\[visual:\d+\]\]/g, `*${words.drawing}*`));
      const said = m.text === readNext ? words.next : m.text || words.explain;
      return `> **${said.replace(/\s*\n\s*/g, ' ')}**`;
    })
    .join('\n\n');
}

export const saveToNotion = (paper: PaperRow, mark: MarkRow, digest: Digest, content: string) =>
  withNotion(async (call) => {
    const target = settings().notion;
    if (!target) throw new Error('notion-reconnect');
    // A page the reader has deleted since is simply made again.
    const alive = async (url: string | null) => (url && (await call('notion-fetch', { id: url }).then(() => true, () => false)) ? url : null);
    const create = async (dataSource: string, properties: Record<string, unknown>, body?: string) => {
      const made = await call('notion-create-pages', {
        parent: { data_source_id: dataSource },
        pages: [{ properties, ...(body ? { content: body } : {}) }],
      });
      const url = pageUrl(made);
      if (!url) throw new Error(`no page address in: ${made.slice(0, 300)}`);
      return url;
    };

    const paperUrl =
      (await alive(paper.notion_url)) ??
      (await create(target.papers, {
        Title: paper.title,
        'arXiv ID': paper.id,
        'userDefined:URL': `https://arxiv.org/abs/${paper.id}`,
        Status: paper.status === 'done' ? 'done' : 'reading',
      }));

    const followUp = ['understood', 'still unclear', 'read next'].find((v) => v === digest.follow_up) ?? 'understood';
    const properties = {
      Concept: digest.concept.slice(0, 200),
      Passage: mark.passage.slice(0, 300),
      'Prior knowledge': (digest.prior_knowledge ?? '').slice(0, 1500),
      Explanation: digest.explanation.slice(0, 1900),
      'Prior work': (digest.prior_work ?? '').slice(0, 1900),
      Paper: [paperUrl],
      Tags: (digest.tags ?? '').slice(0, 200),
      'Follow-up': followUp,
      Section: mark.section,
      'Reader link': `${PUBLIC_URL}/p/${paper.id}?m=${mark.id}`,
    };
    const existing = await alive(mark.notion_url);
    if (!existing) return { paperUrl, lookupUrl: await create(target.lookups, properties, content) };
    await call('notion-update-page', { page_id: existing, command: 'update_properties', properties });
    await call('notion-update-page', { page_id: existing, command: 'replace_content', new_str: content });
    return { paperUrl, lookupUrl: existing };
  });
