// Says what is ready and what is missing. `--json` for agents.
// Exits 0 only when Paper Reader is running and an agent really answers.
import { existsSync } from 'node:fs';

type Check = { name: string; ok: boolean; required: boolean; detail: string; fix?: string };
const checks: Check[] = [];
const root = new URL('..', import.meta.url);

const [major, minor] = process.versions.node.split('.').map(Number);
const nodeOk = major > 22 || (major === 22 && minor >= 18);
checks.push({ name: 'node', ok: nodeOk, required: true, detail: process.version, fix: 'Install Node.js 22.18 or newer' });

const installed = existsSync(new URL('node_modules/hono', root));
checks.push({ name: 'dependencies', ok: installed, required: true, detail: installed ? 'installed' : 'missing', fix: 'npm ci' });

const built = existsSync(new URL('dist/index.html', root));
checks.push({ name: 'build', ok: built, required: true, detail: built ? 'built' : 'missing', fix: 'npm run build' });

let agents: { id: string; name: string }[] = [];
if (nodeOk && installed) {
  const { PORT } = await import('../server/config.ts');
  const { checkAgent, currentAgent, installedAgents } = await import('../server/agent.ts');
  const { stopAcp } = await import('../server/acp.ts');

  agents = installedAgents();
  const found = agents.length > 0;
  checks.push({
    name: 'agent-installed',
    ok: found,
    required: true,
    detail: agents.map((a) => a.id).join(', ') || 'none found on PATH',
    fix: 'Install an agent (claude, codex, agy, opencode, …) or set AGENT_COMMAND in .env',
  });
  if (found) {
    const id = currentAgent();
    const r = await checkAgent();
    await stopAcp();
    const models = r.models.length ? ` Models: ${r.models.map((m) => m.id).join(', ')}` : '';
    checks.push({
      name: 'agent-answers',
      ok: r.ok,
      required: true,
      detail: r.ok ? id : `${id}: ${r.error}${models}`,
      fix: 'Sign in to the agent in a terminal, or choose another agent or model (PUT /api/setup)',
    });
  }

  const url = `http://127.0.0.1:${PORT}`;
  const setup: any = await fetch(`${url}/api/setup`, { signal: AbortSignal.timeout(3000) })
    .then((r) => r.json())
    .catch(() => null);
  const running = Array.isArray(setup?.agents);
  checks.push({ name: 'server', ok: running, required: true, detail: running ? url : `nothing at ${url}`, fix: 'npm start' });
  if (running) {
    checks.push({ name: 'setup-finished', ok: setup.onboarded, required: false, detail: String(setup.onboarded), fix: `Open ${url} or PUT /api/setup` });
    checks.push({ name: 'reader-profile', ok: Boolean(setup.profile), required: false, detail: setup.profile ? 'set' : 'empty', fix: 'Ask what the reader already knows, then PUT /api/setup' });
    checks.push({ name: 'notion', ok: setup.notion, required: false, detail: setup.notion ? 'connected' : 'off', fix: 'Optional: POST /api/setup/notion returns the page where the reader allows access' });
    checks.push({ name: 'language', ok: Boolean(setup.language), required: false, detail: setup.language ?? 'not chosen', fix: 'PUT /api/setup {"language":"<code>"}' });
  }
}

const ok = checks.every((c) => c.ok || !c.required);
if (process.argv.includes('--json')) console.log(JSON.stringify({ ok, agents, checks }, null, 2));
else {
  for (const c of checks) console.log(`${c.ok ? '✓' : c.required ? '✗' : '–'} ${c.name}: ${c.detail}${c.ok ? '' : `\n    ${c.fix}`}`);
}
process.exit(ok ? 0 : 1);
