#!/usr/bin/env node
// A minimal ACP agent: reports what it was sent and whether a shell command was allowed.
import { createInterface } from 'node:readline';
const send = (m) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
let sessions = 0;
let mode = 'agent';
let model = 'small';
const waiting = new Map();
const ask = (kind) =>
  new Promise((resolve) => {
    const id = `p-${kind}`;
    waiting.set(id, resolve);
    const options = [
      { optionId: 'yes', name: 'Allow', kind: 'allow_once' },
      { optionId: 'no', name: 'Reject', kind: 'reject_once' },
    ];
    send({ id, method: 'session/request_permission', params: { sessionId: `s${sessions}`, toolCall: { toolCallId: kind, kind }, options } });
  });
createInterface({ input: process.stdin }).on('line', async (line) => {
  const { id, method, params, result } = JSON.parse(line);
  if (!method) return waiting.get(id)?.(result.outcome.optionId);
  if (method === 'initialize') return send({ id, result: { protocolVersion: 1, agentCapabilities: {} } });
  if (method === 'session/new') {
    const modes = { currentModeId: mode, availableModes: [{ id: 'agent', name: 'Agent' }, { id: 'read-only', name: 'Read-only' }] };
    const options = [{ value: 'small', name: 'Small' }, { value: 'large', name: 'Large' }];
    const configOptions = [{ id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: model, options }];
    return send({ id, result: { sessionId: `s${++sessions}`, modes, configOptions } });
  }
  if (method === 'session/set_mode') return (mode = params.modeId), send({ id, result: {} });
  if (method === 'session/set_config_option') return (model = params.value), send({ id, result: { configOptions: [] } });
  if (method === 'session/prompt') {
    const report = { got: params.prompt[0].text, session: params.sessionId, mode, model, execute: await ask('execute'), search: await ask('search') };
    const update = { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: JSON.stringify(report) } };
    send({ method: 'session/update', params: { sessionId: params.sessionId, update } });
    send({ id, result: { stopReason: 'end_turn' } });
  }
});
