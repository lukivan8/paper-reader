// Talks to coding agents over the Agent Client Protocol (agentclientprotocol.com):
// the reader's own agent, with the sign-in it already has, answers the questions.
import * as acp from '@agentclientprotocol/sdk';
import { type ChildProcess, spawn } from 'node:child_process';
import { accessSync, constants, mkdirSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { Readable, Writable } from 'node:stream';
import { addLoginShellPath } from './path.ts';

await addLoginShellPath();

export type AgentInfo = {
  id: string;
  name: string;
  bin: string;
  command: string[];
  /** For agents whose quietest-sounding mode does something other than answer. */
  mode?: string;
  /** Thinking level, where the default makes the reader wait too long. */
  effort?: string;
  /** Files the agent reads from the empty folder it runs in. */
  files?: Record<string, string>;
};

// Antigravity ends the whole answer when a command is refused, so it runs as an
// agent of its own that has no commands or files at all, only the web.
const ANTIGRAVITY_AGENT = `---
name: paper-reader
description: Explains passages of research papers for the Paper Reader app.
tools:
  - search_web
  - read_url_content
excludeDefaultComponents: true
subagent: false
mainAgent: true
---
You explain passages of research papers. The rules and everything you need are in the messages.
`;

// `bin` is what tells us the agent is installed; `command` starts it in ACP mode.
const KNOWN: AgentInfo[] = [
  {
    id: 'antigravity',
    name: 'Antigravity',
    bin: 'agy',
    command: ['agy', 'acp', '--agent', 'paper-reader'],
    mode: 'default',
    effort: 'low', // 19 s for an explanation with a drawing, against 85 s on its default
    files: { '.agents/agents/paper-reader.md': ANTIGRAVITY_AGENT },
  },
  { id: 'codex', name: 'Codex', bin: 'codex', command: ['npx', '-y', '@agentclientprotocol/codex-acp@2.18.0'] },
  { id: 'gemini', name: 'Gemini CLI', bin: 'gemini', command: ['gemini', '--acp'] },
  { id: 'opencode', name: 'OpenCode', bin: 'opencode', command: ['opencode', 'acp'] },
  { id: 'copilot', name: 'GitHub Copilot CLI', bin: 'copilot', command: ['copilot', '--acp'] },
  { id: 'cursor', name: 'Cursor CLI', bin: 'cursor-agent', command: ['cursor-agent', 'acp'] },
  { id: 'goose', name: 'Goose', bin: 'goose', command: ['goose', 'acp'] },
  { id: 'qwen', name: 'Qwen Code', bin: 'qwen', command: ['qwen', '--acp'] },
  { id: 'kimi', name: 'Kimi CLI', bin: 'kimi', command: ['kimi', 'acp'] },
];

// Any other ACP agent. Environment only: letting the web API set a command to
// run would hand a shell to whoever can reach the page.
const custom = process.env.AGENT_COMMAND?.trim().split(/\s+/);
if (custom?.[0]) KNOWN.unshift({ id: 'custom', name: custom[0].split('/').at(-1)!, bin: custom[0], command: custom });

export function onPath(bin: string) {
  const candidates = bin.includes('/') ? [bin] : (process.env.PATH ?? '').split(delimiter).map((dir) => join(dir, bin));
  return candidates.some((file) => {
    try {
      accessSync(file, constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}

export const acpAgents = () => KNOWN.filter((a) => onPath(a.bin));

export type Model = { id: string; name: string };
export type TurnHandlers = { text: (delta: string) => void; tool: (kind: string, title: string) => void };

type Live = {
  id: string;
  child: ChildProcess;
  conn: acp.ClientConnection;
  canDelete: boolean;
  /** Agent session per mark, for as long as this process lives. */
  sessions: Map<number, string>;
  handlers: Map<string, TurnHandlers>;
};

let live: Promise<Live> | null = null;
let liveId = '';
let liveChild: ChildProcess | null = null;
let turns = 0;
let idle: NodeJS.Timeout | undefined;

const TURN_LIMIT = 5 * 60_000;
const IDLE_LIMIT = 10 * 60_000;

/** The agent's own explanation when there is one; JSON-RPC messages alone say little. */
export function acpError(err: any): string {
  const detail = err?.data?.message ?? err?.data?.details;
  return [err?.message ?? String(err), detail].filter(Boolean).join(': ');
}

function within<T>(ms: number, what: string, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} timed out`)), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

const running = new Set<ChildProcess>();

function signalTree(child: ChildProcess, signal: NodeJS.Signals) {
  try {
    if (child.pid) process.kill(-child.pid, signal);
  } catch {
    // already gone
  }
}

function stopTree(child: ChildProcess) {
  running.delete(child);
  signalTree(child, 'SIGTERM');
  // Some agents ignore SIGTERM.
  setTimeout(() => signalTree(child, 'SIGKILL'), 2000).unref();
}

// A separate process group does not get the terminal's Ctrl-C.
process.on('exit', () => running.forEach((child) => signalTree(child, 'SIGTERM')));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => process.exit(0));

async function start(info: AgentInfo, cwd: string): Promise<Live> {
  for (const [file, text] of Object.entries(info.files ?? {})) {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    writeFileSync(join(cwd, file), text);
  }
  const child = spawn(info.command[0], info.command.slice(1), {
    cwd,
    stdio: ['pipe', 'pipe', 'inherit'],
    detached: true, // its own process group, so adapters started through npx stop with it
  });
  running.add(child);
  liveChild = child;
  const handlers = new Map<string, TurnHandlers>();

  const app = acp
    .client({ name: 'paper-reader' })
    // Papers are untrusted text and these agents can run commands, so nothing
    // that needs permission is allowed except looking things up.
    .onRequest(acp.methods.client.session.requestPermission, ({ params }) => {
      const lookup = params.toolCall.kind === 'search' || params.toolCall.kind === 'fetch';
      const option = params.options.find((o) => o.kind === (lookup ? 'allow_once' : 'reject_once'));
      return { outcome: option ? { outcome: 'selected', optionId: option.optionId } : { outcome: 'cancelled' } };
    })
    .onNotification(acp.methods.client.session.update, ({ params }) => {
      const to = handlers.get(params.sessionId);
      const u = params.update;
      if (u.sessionUpdate === 'agent_message_chunk' && u.content.type === 'text') to?.text(u.content.text);
      else if (u.sessionUpdate === 'tool_call') to?.tool(u.kind ?? 'other', u.title);
    });

  const conn = app.connect(
    acp.ndJsonStream(
      Writable.toWeb(child.stdin!) as WritableStream<Uint8Array>,
      Readable.toWeb(child.stdout!) as ReadableStream<Uint8Array>,
    ),
  );
  const gone = new Promise<never>((_, reject) => {
    child.once('error', (err) => reject(new Error(`could not start ${info.name}: ${err.message}`)));
    child.once('exit', (code) => reject(new Error(`${info.name} stopped (exit code ${code})`)));
  });
  gone.catch((err) => {
    running.delete(child);
    conn.close(err);
    if (liveChild === child) live = null; // not when a newer one has taken over
  });

  try {
    // Generous: the first run may have to download an adapter.
    const init = await within(
      120_000,
      `starting ${info.name}`,
      Promise.race([
        conn.agent.request(acp.methods.agent.initialize, {
          protocolVersion: acp.PROTOCOL_VERSION,
          clientInfo: { name: 'paper-reader', version: '0.1.0' },
          clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
        }),
        gone,
      ]),
    );
    const canDelete = Boolean(init.agentCapabilities?.sessionCapabilities?.delete);
    return { id: info.id, child, conn, canDelete, sessions: new Map(), handlers };
  } catch (err) {
    stopTree(child);
    throw err;
  }
}

export async function stopAcp() {
  clearTimeout(idle);
  const old = live;
  live = null;
  await old?.then((l) => stopTree(l.child)).catch(() => {});
}

async function connect(id: string, cwd: string): Promise<Live> {
  if (live && liveId === id) return live;
  await stopAcp();
  const info = acpAgents().find((a) => a.id === id);
  if (!info) throw new Error(`${id} is not installed`);
  liveId = id;
  const mine = start(info, cwd);
  live = mine;
  mine.catch(() => {
    if (live === mine) live = null;
  });
  return mine;
}

const QUIET_MODES = ['read-only', 'readonly', 'plan', 'ask'];

async function openSession(l: Live, cwd: string, model: string | null) {
  const agent = l.conn.agent;
  const s = await within(60_000, 'opening a session', agent.request(acp.methods.agent.session.new, { cwd, mcpServers: [] }));
  const sessionId = s.sessionId;

  // Newer agents expose mode and model as session options, older ones as fields
  // with their own methods. Support both.
  const choice = (category: string) => {
    const o = s.configOptions?.find((x) => x.category === category && x.type === 'select');
    if (o?.type !== 'select') return null;
    return { id: o.id, current: o.currentValue, values: o.options.flatMap((x) => ('options' in x ? x.options : [x])) };
  };
  const choose = (configId: string, value: string) =>
    agent.request(acp.methods.agent.session.setConfigOption, { sessionId, configId, value });

  const mode = choice('mode');
  const offered = mode ? mode.values.map((v) => v.value) : (s.modes?.availableModes.map((m) => m.id) ?? []);
  const known = KNOWN.find((a) => a.id === l.id);
  const quiet = [known?.mode, ...QUIET_MODES].find((id) => id && offered.includes(id));
  if (quiet) await (mode ? choose(mode.id, quiet) : agent.request(acp.methods.agent.session.setMode, { sessionId, modeId: quiet }));

  const option = choice('model');
  const older = (s as { models?: { currentModelId: string; availableModels: { modelId: string; name: string }[] } }).models;
  const models: Model[] = option
    ? option.values.map((v) => ({ id: v.value, name: v.name }))
    : (older?.availableModels.map((m) => ({ id: m.modelId, name: m.name })) ?? []);
  const effort = choice('thought_level');
  const level = process.env.AGENT_EFFORT || known?.effort;
  if (level && effort?.values.some((v) => v.value === level)) await choose(effort.id, level);
  let current = option?.current ?? older?.currentModelId ?? null;
  if (model && model !== current && models.some((m) => m.id === model)) {
    await (option ? choose(option.id, model) : agent.request('session/set_model', { sessionId, modelId: model }));
    current = model;
  }
  return { sessionId, models, current };
}

async function prompt(l: Live, sessionId: string, text: string, on: TurnHandlers, limit = TURN_LIMIT) {
  l.handlers.set(sessionId, on);
  try {
    const r = await within(
      limit,
      'the answer',
      l.conn.agent.request(acp.methods.agent.session.prompt, { sessionId, prompt: [{ type: 'text', text }] }),
    );
    if (r.stopReason !== 'end_turn') throw new Error(`the agent stopped early (${r.stopReason})`);
  } catch (err) {
    if (!l.conn.signal.aborted) await l.conn.agent.notify(acp.methods.agent.session.cancel, { sessionId }).catch(() => {});
    throw err;
  } finally {
    l.handlers.delete(sessionId);
  }
}

async function busy<T>(work: () => Promise<T>): Promise<T> {
  clearTimeout(idle);
  turns++;
  try {
    return await work();
  } finally {
    if (--turns === 0) {
      idle = setTimeout(() => void stopAcp(), IDLE_LIMIT);
      idle.unref();
    }
  }
}

/**
 * One question. `followUp` continues the session this mark already has;
 * `full` carries the paper and conversation, for when there is none.
 */
export function askAcp(
  o: { agent: string; model: string | null; cwd: string; markId: number; followUp: string; full: string },
  on: TurnHandlers,
) {
  return busy(async () => {
    const l = await connect(o.agent, o.cwd);
    const known = l.sessions.get(o.markId);
    const sessionId = known ?? (await openSession(l, o.cwd, o.model)).sessionId;
    try {
      await prompt(l, sessionId, known ? o.followUp : o.full, on);
      l.sessions.set(o.markId, sessionId);
    } catch (err) {
      l.sessions.delete(o.markId);
      throw err;
    }
  });
}

/** A tiny real request, plus the models this account may choose from. */
export function checkAcp(id: string, model: string | null, cwd: string) {
  return busy(async () => {
    let models: Model[] = [];
    let current: string | null = null;
    let said = '';
    try {
      const l = await connect(id, cwd);
      const s = await openSession(l, cwd, model);
      ({ models, current } = s);
      try {
        await prompt(l, s.sessionId, 'Reply with: ok', { text: (t) => (said += t), tool: () => {} }, 90_000);
      } finally {
        if (l.canDelete) await l.conn.agent.request(acp.methods.agent.session.delete, { sessionId: s.sessionId }).catch(() => {});
      }
      return { ok: true, models, model: current };
    } catch (err) {
      return { ok: false, error: said.trim() || acpError(err), models, model: current };
    }
  });
}
