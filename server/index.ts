import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { readFileSync } from 'node:fs';
import { activeRun, checkAgent, currentAgent, installedAgents, READ_NEXT, startAsk, startSave, subscribe, type RunEvent } from './agent.ts';
import { fetchPaper, parseArxivId, resolveByTitle } from './arxiv.ts';
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { DATA_DIR, HOST, NOTE_QUESTIONS, PORT, PUBLIC_URL, ROOT } from './config.ts';
import { db, q } from './db.ts';
import { disconnectNotion, finishNotion, notionConnected, notionReady, prepareDatabases, startNotion } from './notion.ts';
import { profile, russian, saveProfile, settings, updateSettings } from './settings.ts';

const app = new Hono();
const api = new Hono();

function sameHost(origin: string, host: string | undefined) {
  return URL.canParse(origin) && (new URL(origin).host === host || origin === PUBLIC_URL);
}

// There is no login, so other websites open in the same browser must not be able
// to change anything or spend agent usage here.
api.use('*', async (c, next) => {
  // Over plain http on a home network browsers leave sec-fetch-site out, hence origin too.
  const origin = c.req.header('origin');
  const foreign = c.req.header('sec-fetch-site') === 'cross-site' || (origin !== undefined && !sameHost(origin, c.req.header('host')));
  if (c.req.method !== 'GET' && foreign) return c.json({ error: 'cross-site' }, 403);
  await next();
});

// ---- setup ----
api.get('/setup', (c) => {
  const s = settings();
  // A library that already holds papers predates setup or has moved past it.
  return c.json({ onboarded: s.onboarded || q.papers().length > 0, profile: profile(), agent: currentAgent(), agents: installedAgents(), notion: notionReady(), notionConnected: notionConnected(), language: s.language });
});

api.put('/setup', async (c) => {
  const b = await c.req.json<{ profile?: string; onboarded?: boolean; agent?: string; model?: string | null; language?: string; notion?: null | { papers: string; lookups: string } }>();
  if (typeof b.profile === 'string') saveProfile(b.profile);
  if (typeof b.onboarded === 'boolean') updateSettings({ onboarded: b.onboarded });
  if (b.agent !== undefined) {
    if (!installedAgents().some((a) => a.id === b.agent)) return c.json({ error: 'unknown-agent' }, 400);
    updateSettings({ agent: b.agent, model: null });
  }
  if (b.model !== undefined) updateSettings({ model: b.model === null ? null : String(b.model).slice(0, 200) });
  if (b.language !== undefined) {
    if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(String(b.language))) return c.json({ error: 'bad-language' }, 400);
    updateSettings({ language: String(b.language) });
  }
  if (b.notion === null) disconnectNotion();
  else if (b.notion) {
    const uuid = /^[0-9a-f]{8}-?([0-9a-f]{4}-?){3}[0-9a-f]{12}$/i;
    if (!uuid.test(b.notion.papers) || !uuid.test(b.notion.lookups)) return c.json({ error: 'bad-notion-id' }, 400);
    updateSettings({ notion: { papers: b.notion.papers, lookups: b.notion.lookups } });
  }
  return c.json({ ok: true });
});

api.post('/setup/agent', async (c) => c.json(await checkAgent()));

// Without a sign-in this answers with the Notion page to open; with one, it makes sure the databases exist.
api.post('/setup/notion', async (c) => {
  try {
    if (!notionConnected()) return c.json({ url: await startNotion(c.req.header('origin')) });
    if (!notionReady()) await prepareDatabases();
    return c.json({ ok: true });
  } catch (err: any) {
    console.error('[notion]', err);
    if (err?.message !== 'notion-reconnect') return c.json({ error: 'notion-failed' }, 502);
    disconnectNotion();
    return c.json({ error: 'notion-reconnect' }, 409);
  }
});

// Notion sends the reader back here after they allow (or refuse) access.
api.get('/setup/notion/callback', async (c) => {
  try {
    await finishNotion(c.req.query('state') ?? '', c.req.query('code') ?? '');
    return c.redirect('/setup?notion=ok');
  } catch (err) {
    console.error('[notion] sign-in', err);
    return c.redirect('/setup?notion=failed');
  }
});

api.get('/papers', (c) => c.json(q.papers()));

api.post('/papers', async (c) => {
  const { input, title } = await c.req.json<{ input?: string; title?: string }>();
  const id = input ? parseArxivId(input) : title ? await resolveByTitle(title).catch(() => null) : null;
  if (!id) return c.json({ error: title ? 'not-on-arxiv' : 'not-arxiv' }, title ? 404 : 400);
  if (q.paper(id)) return c.json({ id });
  try {
    const p = await fetchPaper(id);
    const now = Date.now();
    // New papers join the end of the reading list.
    db.prepare(
      `INSERT INTO papers (id, title, abstract, html, text, source_url, added_at, opened_at, list_pos)
       VALUES (?,?,?,?,?,?,?,?, (SELECT COALESCE(MAX(list_pos), 0) + 1 FROM papers))`,
    ).run(p.id, p.title, p.abstract, p.html, p.text, p.sourceUrl, now, now);
    return c.json({ id });
  } catch (err: any) {
    const noHtml = err?.message === 'no-html';
    return c.json({ error: noHtml ? 'no-html' : 'fetch-failed' }, noHtml ? 404 : 502);
  }
});

api.get('/papers/:id', (c) => {
  const p = q.paper(c.req.param('id'));
  if (!p) return c.json({ error: 'not-found' }, 404);
  db.prepare(
    "UPDATE papers SET opened_at = ?, status = CASE WHEN status = 'to read' THEN 'reading' ELSE status END WHERE id = ?",
  ).run(Date.now(), p.id);
  return c.json({ id: p.id, title: p.title, html: p.html, marks: q.marks(p.id), status: p.status === 'to read' ? 'reading' : p.status, notes: p.notes, questions: noteQuestions(), notion: notionReady() });
});

function noteQuestions(): string[] {
  const file = `${DATA_DIR}/note-questions.md`;
  const standard = NOTE_QUESTIONS[russian() ? 'ru' : 'en'];
  if (!existsSync(file)) return standard;
  const lines = readFileSync(file, 'utf8')
    .split('\n')
    .map((l) => l.replace(/^\s*[-*\d.]+\s*/, '').trim())
    .filter(Boolean);
  return lines.length ? lines : standard;
}

api.put('/papers/:id/notes', async (c) => {
  const p = q.paper(c.req.param('id'));
  if (!p) return c.json({ error: 'not-found' }, 404);
  const { notes } = await c.req.json<{ notes: string }>();
  const text = String(notes ?? '').slice(0, 100_000);
  db.prepare('UPDATE papers SET notes = ? WHERE id = ?').run(text, p.id);
  return c.json({ ok: true });
});

api.patch('/papers/:id', async (c) => {
  const p = q.paper(c.req.param('id'));
  if (!p) return c.json({ error: 'not-found' }, 404);
  const b = await c.req.json<{ status?: string; inList?: boolean }>();
  if (b.status !== undefined) {
    if (!['to read', 'reading', 'done'].includes(b.status)) return c.json({ error: 'bad-status' }, 400);
    db.prepare('UPDATE papers SET status = ? WHERE id = ?').run(b.status, p.id);
  }
  if (b.inList === true) {
    db.prepare(
      'UPDATE papers SET list_pos = (SELECT COALESCE(MAX(list_pos), 0) + 1 FROM papers) WHERE id = ? AND list_pos IS NULL',
    ).run(p.id);
  } else if (b.inList === false) {
    db.prepare('UPDATE papers SET list_pos = NULL WHERE id = ?').run(p.id);
  }
  return c.json({ ok: true });
});

api.put('/reading-list', async (c) => {
  const { order } = await c.req.json<{ order: string[] }>();
  if (!Array.isArray(order)) return c.json({ error: 'bad-order' }, 400);
  const set = db.prepare('UPDATE papers SET list_pos = ? WHERE id = ?');
  db.exec('BEGIN');
  try {
    order.forEach((id, i) => set.run(i + 1, String(id)));
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return c.json({ ok: true });
});

api.delete('/papers/:id', (c) => {
  db.prepare('DELETE FROM papers WHERE id = ?').run(c.req.param('id'));
  return c.json({ ok: true });
});

api.post('/papers/:id/marks', async (c) => {
  const p = q.paper(c.req.param('id'));
  if (!p) return c.json({ error: 'not-found' }, 404);
  const b = await c.req.json<any>();
  if (b.kind !== 'highlight' && b.kind !== 'drill') return c.json({ error: 'bad-kind' }, 400);
  if (typeof b.exact !== 'string' || !b.exact.trim()) return c.json({ error: 'empty' }, 400);
  const r = db
    .prepare(
      'INSERT INTO marks (paper_id, kind, start, end, exact, prefix, suffix, passage, section, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    )
    .run(
      p.id,
      b.kind,
      Number(b.start) | 0,
      Number(b.end) | 0,
      b.exact.slice(0, 20_000),
      String(b.prefix ?? '').slice(0, 300),
      String(b.suffix ?? '').slice(0, 300),
      String(b.passage ?? b.exact).slice(0, 20_000),
      String(b.section ?? '').slice(0, 300),
      Date.now(),
    );
  const { session_id: _s, ...mark } = q.mark(Number(r.lastInsertRowid))!;
  return c.json(mark);
});

const markOf = (c: any) => q.mark(Number(c.req.param('id')));

api.delete('/marks/:id', (c) => {
  db.prepare('DELETE FROM marks WHERE id = ?').run(Number(c.req.param('id')));
  return c.json({ ok: true });
});

api.get('/marks/:id/messages', (c) => {
  const mark = markOf(c);
  if (!mark) return c.json({ error: 'not-found' }, 404);
  const run = activeRun(mark.id);
  return c.json({
    messages: q.messages(mark.id).map((m) => ({ id: m.id, role: m.role, text: m.text, tools: JSON.parse(m.tools), visuals: JSON.parse(m.visuals ?? '[]') })),
    running: run?.kind ?? null,
    notion_url: mark.notion_url,
  });
});

api.post('/marks/:id/ask', async (c) => {
  const mark = markOf(c);
  if (!mark) return c.json({ error: 'not-found' }, 404);
  const paper = q.paper(mark.paper_id)!;
  const body = await c.req.json<{ text?: string; action?: string }>().catch(() => ({}) as { text?: string; action?: string });
  const next = body.action === 'next';
  const note = String(body.text ?? '').trim();
  const hasThread = q.messages(mark.id).length > 0;
  if (next ? !hasThread : hasThread && !note) return c.json({ error: 'empty' }, 400);
  if (mark.kind !== 'drill') db.prepare("UPDATE marks SET kind = 'drill' WHERE id = ?").run(mark.id);
  if (!startAsk(mark, paper, next ? READ_NEXT : note)) return c.json({ error: 'busy' }, 409);
  return c.json({ ok: true }, 202);
});

api.post('/marks/:id/save', (c) => {
  const mark = markOf(c);
  if (!mark) return c.json({ error: 'not-found' }, 404);
  if (!startSave(mark, q.paper(mark.paper_id)!)) return c.json({ error: 'busy' }, 409);
  return c.json({ ok: true }, 202);
});

// Live events for the mark's in-flight turn. Replays what has streamed so far,
// so a client that reconnects mid-answer catches up.
api.get('/marks/:id/stream', (c) => {
  const id = Number(c.req.param('id'));
  return streamSSE(c, async (stream) => {
    const run = activeRun(id);
    if (!run) {
      await stream.writeSSE({ data: JSON.stringify({ type: 'idle' }) });
      return;
    }
    const queue: RunEvent[] = [];
    let wake: (() => void) | null = null;
    const off = subscribe(id, (e) => {
      queue.push(e);
      wake?.();
    });
    stream.onAbort(() => {
      off?.();
      wake?.();
    });
    await stream.writeSSE({ data: JSON.stringify({ type: 'sync', kind: run.kind, text: run.kind === 'ask' ? run.text : '', tools: run.tools, visuals: run.visuals }) });
    while (!stream.aborted) {
      if (!queue.length) {
        await new Promise<void>((r) => {
          wake = r;
          setTimeout(r, 15_000);
        });
        wake = null;
        if (!queue.length && !stream.aborted) await stream.writeSSE({ event: 'ping', data: '' });
        continue;
      }
      const e = queue.shift()!;
      await stream.writeSSE({ data: JSON.stringify(e) });
      if (e.type === 'done' || e.type === 'error' || e.type === 'saved') break;
    }
    off?.();
  });
});

app.route('/api', api);
// The app shell and service worker must always be revalidated, or an installed
// app can sit on an old build; hashed assets are safe to cache.
app.use('/*', async (c, next) => {
  await next();
  const path = c.req.path;
  if (path.startsWith('/api/')) return;
  c.header('Cache-Control', path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
});
app.use('/*', serveStatic({ root: './dist' }));
app.get('*', (c) => {
  try {
    return c.html(readFileSync(`${ROOT}dist/index.html`, 'utf8'));
  } catch {
    return c.text('client not built: run npm run build', 503);
  }
});

function homeAddresses() {
  const all = Object.values(networkInterfaces()).flatMap((list) => list ?? []);
  return all.filter((a) => a.family === 'IPv4' && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a.address)).map((a) => a.address);
}

process.chdir(ROOT);
serve({ fetch: app.fetch, port: PORT, hostname: HOST }, (info) => {
  console.log(`paper-reader on http://localhost:${info.port}`);
  if (HOST === '0.0.0.0') for (const a of homeAddresses()) console.log(`on your network: http://${a}:${info.port}`);
});
