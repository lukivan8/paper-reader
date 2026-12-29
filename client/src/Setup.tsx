import { ArrowRight, Check, LoaderCircle, RotateCw } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, type AgentCheck, type Setup as SetupState } from './api';

type Check = 'busy' | 'ok' | 'off' | 'failed';

/** First-run setup. The same page stays reachable from the library as settings. */
export function Setup({ first, onDone }: { first: boolean; onDone: () => void }) {
  const [agents, setAgents] = useState<SetupState['agents']>([]);
  const [agent, setAgent] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Check>('busy');
  const [check, setCheck] = useState<AgentCheck | null>(null);
  const [profile, setProfile] = useState<string | null>(null);
  const [notion, setNotion] = useState<Check>('off');
  const [notionError, setNotionError] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const latest = useRef(0);

  /** Apply a choice, if any, then ask the agent something tiny to see that it answers. */
  const tryAgent = useCallback(async (choice?: { agent?: string; model?: string }) => {
    const turn = ++latest.current;
    setAnswers('busy');
    if (choice?.agent) {
      setAgent(choice.agent);
      setCheck(null);
    }
    let result: AgentCheck;
    try {
      if (choice) await api.updateSetup(choice);
      result = await api.checkAgent();
    } catch {
      result = { ok: false, error: 'The Paper Reader server did not answer.', models: [], model: null };
    }
    if (turn !== latest.current) return; // a newer choice is being checked
    setCheck(result);
    setAnswers(result.ok ? 'ok' : 'failed');
  }, []);

  useEffect(() => {
    api
      .setup()
      .then((s) => {
        setAgents(s.agents);
        setAgent(s.agent);
        setProfile(s.profile);
        setNotion(s.notion ? 'ok' : 'off');
        if (s.agents.length) void tryAgent();
        else setAnswers('failed');
      })
      .catch(() => {
        setProfile('');
        setAnswers('failed');
      });
  }, [tryAgent]);

  const name = agents.find((a) => a.id === agent)?.name ?? 'Your agent';

  const connectNotion = async () => {
    setNotion('busy');
    try {
      await api.createNotion();
      setNotion('ok');
    } catch (err) {
      setNotion('failed');
      setNotionError(
        err instanceof ApiError && err.code === 'no-connector'
          ? 'Your Claude account has no Notion connector yet. Add it at claude.ai under Settings → Connectors, then try again.'
          : 'The databases could not be confirmed. Check Notion for “Papers” and “Lookups” before trying again, so you do not get duplicates.',
      );
    }
  };

  const finish = async () => {
    setLeaving(true);
    setSaveFailed(false);
    try {
      await api.updateSetup({ profile: profile ?? undefined, onboarded: true });
      onDone();
    } catch {
      setSaveFailed(true);
      setLeaving(false);
    }
  };

  return (
    <main className="mx-auto min-h-dvh max-w-xl px-5 pt-[calc(2.5rem+env(safe-area-inset-top,0px))] pb-12">
      <h1 className="m-0 font-serif text-3xl font-semibold">{first ? 'Paper Reader' : 'Setup'}</h1>
      {first && (
        <p className="mt-2 mb-0 leading-relaxed text-muted">
          Read arXiv papers and select anything you don’t follow to get it explained in place.
        </p>
      )}

      <Section title="Who explains" state={answers}>
        {agents.length > 1 && (
          <div className="mb-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Agent">
            {agents.map((a) => (
              <button
                key={a.id}
                type="button"
                role="radio"
                aria-checked={a.id === agent}
                disabled={notion === 'busy'}
                onClick={() => a.id !== agent && void tryAgent({ agent: a.id })}
                className={`h-11 rounded-full border px-5 text-sm font-semibold ${a.id === agent ? 'border-ink bg-ink text-surface' : 'border-line bg-raised text-ink'}`}
              >
                {a.name}
              </button>
            ))}
          </div>
        )}
        {answers === 'busy' && agent && <p className="m-0">Checking that {name} answers…</p>}
        {answers === 'ok' && <p className="m-0">{name} answers, using the account it is already signed in to.</p>}
        {answers === 'failed' && agents.length === 0 && (
          <p className="m-0">
            No agent found on the computer running Paper Reader. Install Claude Code, Codex, Gemini CLI, OpenCode or
            another agent that speaks ACP, sign in to it, then restart Paper Reader.
          </p>
        )}
        {answers === 'failed' && agents.length > 0 && (
          <>
            <p className="m-0">
              {name} did not answer. Open it in a terminal on the computer running Paper Reader and make sure it is signed
              in{check?.models.length ? ', or pick another model' : ''}.
            </p>
            {check?.error && <p className="mt-2 mb-0 text-sm break-words text-red-500">{check.error}</p>}
          </>
        )}
        {!!check?.models.length && (
          <label className="mt-3 flex items-center gap-3">
            Model
            <select
              value={check.model ?? ''}
              disabled={answers === 'busy'}
              onChange={(e) => void tryAgent({ model: e.target.value })}
              className="h-11 min-w-0 flex-1 rounded-full border border-line bg-raised px-4 text-base text-ink"
            >
              {check.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {answers === 'failed' && agents.length > 0 && (
          <Action onClick={() => void tryAgent()}>
            <RotateCw size={16} /> Check again
          </Action>
        )}
      </Section>

      <Section title="About you">
        <label htmlFor="profile">
          Optional. What do you already know well? Explanations will compare new ideas to it.
        </label>
        <textarea
          id="profile"
          rows={4}
          value={profile ?? ''}
          disabled={profile === null}
          onChange={(e) => setProfile(e.target.value)}
          maxLength={2000}
          placeholder="Backend developer, comfortable with databases and basic statistics. New to machine learning."
          className="mt-3 block w-full rounded-2xl bg-line/40 px-4 py-3 text-base leading-relaxed text-ink placeholder:text-muted/70"
        />
      </Section>

      {agent === 'claude' && (
      <Section title="Notion" state={notion}>
        {notion === 'ok' ? (
          <>
            <p className="m-0">Answers can be saved to your Notion with the cloud button.</p>
            <Action
              onClick={() => {
                void api.updateSetup({ notion: null }).then(async () => setNotion((await api.setup()).notion ? 'ok' : 'off'));
              }}
            >
              Stop using Notion
            </Action>
          </>
        ) : (
          <>
            <p className="m-0">
              Optional. Keep explanations in Notion: this creates two private databases, Papers and Lookups, through the
              Notion connector of your Claude account.
            </p>
            {notion === 'failed' && <p className="mt-2 mb-0 text-red-500">{notionError}</p>}
            <Action onClick={connectNotion} disabled={notion === 'busy' || answers !== 'ok'}>
              {notion === 'busy' && <LoaderCircle size={16} className="animate-spin" />}
              {notion === 'busy' ? 'Creating databases…' : 'Create databases'}
            </Action>
          </>
        )}
      </Section>
      )}

      {saveFailed && <p className="mt-6 mb-0 text-sm text-red-500">Your answers were not saved. Try again.</p>}
      <button
        type="button"
        onClick={finish}
        disabled={leaving || notion === 'busy'}
        className="mt-8 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink font-semibold text-surface disabled:opacity-40"
      >
        {first ? 'Start reading' : 'Save'} <ArrowRight size={18} />
      </button>
    </main>
  );
}

function Section({ title, state, children }: { title: string; state?: Check; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="m-0 mb-1.5 flex items-center gap-2 text-base font-semibold">
        {title}
        {state === 'busy' && <LoaderCircle size={16} className="animate-spin text-muted" aria-label="Checking" />}
        {state === 'ok' && <Check size={18} className="text-drill" aria-label="Connected" />}
      </h2>
      <div className="text-[0.95rem] leading-relaxed text-muted">{children}</div>
    </section>
  );
}

function Action(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className="mt-3 flex h-11 items-center gap-2 rounded-full border border-line bg-raised px-5 text-sm font-semibold text-ink disabled:opacity-40"
    />
  );
}
