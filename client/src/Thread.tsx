import { createMathPlugin } from '@streamdown/math';
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  CloudCheck,
  CloudUpload,
  Compass,
  Globe,
  LoaderCircle,
  Plus,
  Search,
  Sparkles,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import { Fragment, memo, useCallback, useEffect, useRef, useState } from 'react';
import { Streamdown } from 'streamdown';
import { api, ARXIV_RE, type Mark, type Message, type Thread as ThreadData, type ToolUse } from './api';
import { t } from './i18n';
import { IconButton, SheetBody, SheetFooter, SheetHeader } from './Sheet';
import { Visual } from './Visual';

/** A user turn that asks for reading suggestions rather than carrying typed text. */
const READ_NEXT = '[[read-next]]';
const VISUAL_MARK = /\[\[visual:(\d+)\]\]/;

const plugins = { math: createMathPlugin({ singleDollarTextMath: true }) };

/** Links in answers: visibly links, and arXiv ones can go straight into the library. */
function AnswerLink(props: React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  const href = props.href ?? '';
  const arxiv = /^https?:\/\/([a-z0-9-]+\.)*arxiv\.org\//.test(href) ? href.match(ARXIV_RE)?.[0] : undefined;
  const [state, setState] = useState<'idle' | 'adding' | 'added' | 'failed'>('idle');
  const add = async () => {
    if (!arxiv || state === 'adding' || state === 'added') return;
    setState('adding');
    try {
      await api.addPaper(arxiv);
      setState('added');
    } catch {
      setState('failed');
    }
  };
  return (
    <>
      <a href={href} target="_blank" rel="noopener noreferrer">
        {props.children}
        <ArrowUpRight size={14} className="ml-0.5 inline align-[-1px]" aria-hidden />
      </a>
      {arxiv && (
        <button
          type="button"
          onClick={add}
          aria-label={state === 'added' ? t('In your library') : t('Add to library')}
          title={state === 'added' ? t('In your library') : t('Add to library')}
          className={`ml-1.5 inline-grid size-7 place-items-center rounded-full align-middle ${state === 'added' ? 'bg-drill/20 text-drill' : state === 'failed' ? 'bg-red-500/15 text-red-500' : 'bg-line/70 text-ink'}`}
        >
          {state === 'adding' ? (
            <LoaderCircle size={14} className="animate-spin" />
          ) : state === 'added' ? (
            <Check size={14} />
          ) : state === 'failed' ? (
            <TriangleAlert size={14} />
          ) : (
            <Plus size={14} />
          )}
        </button>
      )}
    </>
  );
}

const components = { a: AnswerLink };

const Prose = memo(function Prose({ text, streaming }: { text: string; streaming: boolean }) {
  return (
    <div className="answer">
      <Streamdown
        plugins={plugins}
        components={components}
        isAnimating={streaming}
        controls={false}
        linkSafety={{ enabled: false }}
      >
        {text}
      </Streamdown>
    </div>
  );
});

/** An answer is prose with drawings placed where the agent called its drawing tool. */
function Answer({ text, visuals, streaming }: { text: string; visuals: string[]; streaming: boolean }) {
  const parts = text.split(VISUAL_MARK); // [prose, index, prose, index, ...]
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          visuals[Number(part)] && <Visual key={i} html={visuals[Number(part)]} />
        ) : (
          part.trim() && <Prose key={i} text={part} streaming={streaming && i === parts.length - 1} />
        ),
      )}
    </>
  );
}

const TOOL_ICON: Record<string, typeof Search> = { search: Search, fetch: Globe };

function Tools({ tools, live }: { tools: ToolUse[]; live?: boolean }) {
  if (!tools.length) return null;
  const last = tools[tools.length - 1];
  return (
    <div className="mb-2 flex items-center gap-2 text-muted">
      {tools.map((t, i) => {
        const Icon = TOOL_ICON[t.name] ?? Sparkles;
        return <Icon key={i} size={14} aria-label={t.name} />;
      })}
      {live && last.detail && <span className="truncate text-xs">{last.detail}</span>}
    </div>
  );
}

type Live = { text: string; tools: ToolUse[]; visuals: string[] };

export function Thread(props: {
  mark: Mark;
  canSave: boolean;
  onChange: (patch: Partial<Mark>) => void;
  onDelete: () => void;
  onClose: () => void;
  onInputFocus: () => void;
}) {
  const { mark } = props;
  const [thread, setThread] = useState<ThreadData | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<false | string>(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [draft, setDraft] = useState('');
  const es = useRef<EventSource | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const onChange = useRef(props.onChange);
  onChange.current = props.onChange;

  const refresh = useCallback(async () => {
    const next = await api.thread(mark.id);
    setThread(next);
    return next;
  }, [mark.id]);

  const attach = useCallback(() => {
    es.current?.close();
    const source = new EventSource(`/api/marks/${mark.id}/stream`);
    es.current = source;
    source.onmessage = (ev) => {
      const e = JSON.parse(ev.data);
      if (e.type === 'sync') {
        if (e.kind === 'ask') setLive({ text: e.text, tools: e.tools, visuals: e.visuals ?? [] });
        else setSaving(true);
      } else if (e.type === 'delta') {
        setLive((l) => ({ text: (l?.text ?? '') + e.text, tools: l?.tools ?? [], visuals: l?.visuals ?? [] }));
      } else if (e.type === 'tool') {
        setLive((l) => (l ? { ...l, tools: [...l.tools, e.tool] } : l));
      } else if (e.type === 'visual') {
        setLive((l) => {
          const base = l ?? { text: '', tools: [], visuals: [] };
          const visuals = [...base.visuals];
          visuals[e.index] = e.html;
          return { ...base, visuals };
        });
      } else {
        // idle | done | saved | error: the turn is over
        source.close();
        if (e.type === 'saved') onChange.current({ notion_url: e.url });
        if (e.type === 'error') setFailed(String(e.message));
        setSaving(false);
        void refresh().finally(() => setLive(null));
      }
    };
  }, [mark.id, refresh]);

  useEffect(() => {
    let alive = true;
    refresh()
      .then((t) => {
        if (alive && t.running) attach();
      })
      .catch(() => alive && setFailed('failed'));
    return () => {
      alive = false;
      es.current?.close();
    };
  }, [refresh, attach]);

  const busy = live !== null || saving;

  const send = async (text: string, action?: 'next') => {
    if (busy) return;
    setFailed(false);
    setDraft('');
    setThread((t) => ({
      messages: [
        ...(t?.messages ?? []),
        { id: -Date.now(), role: 'user', text, tools: [], visuals: [] } satisfies Message,
      ],
      running: 'ask',
      notion_url: t?.notion_url ?? null,
    }));
    setLive({ text: '', tools: [], visuals: [] });
    requestAnimationFrame(() => body.current?.scrollTo({ top: body.current.scrollHeight, behavior: 'smooth' }));
    try {
      await api.ask(mark.id, action ? '' : text, action);
      if (mark.kind !== 'drill') onChange.current({ kind: 'drill' });
      attach();
    } catch {
      setLive(null);
      setFailed('failed');
      void refresh();
    }
  };

  const save = async () => {
    if (busy) return;
    setFailed(false);
    setSaving(true);
    try {
      await api.save(mark.id);
      attach();
    } catch {
      setSaving(false);
      setFailed('failed');
    }
  };

  const messages = thread?.messages ?? [];
  const hasAnswer = messages.some((m) => m.role === 'assistant');
  // Nothing asked yet: the first message may be left empty to get the standard explanation.
  const fresh = thread !== null && messages.length === 0 && !live;
  const tone = mark.kind === 'drill' ? 'border-drill' : 'border-mark';
  const quote = (
    <p className={`m-0 line-clamp-2 min-w-0 flex-1 border-l-[3px] ${tone} pl-3 font-serif text-[0.95rem] leading-snug text-muted`}>
      {mark.passage}
    </p>
  );

  return (
    <>
      <SheetHeader>
        <div className="flex items-start gap-1">
          {fresh ? <div className="flex-1" /> : quote}
          {hasAnswer && (props.canSave || mark.notion_url) &&
            (saving ? (
              <IconButton label={t('Saving to Notion')} disabled>
                <LoaderCircle size={20} className="animate-spin" />
              </IconButton>
            ) : mark.notion_url ? (
              <IconButton label={t('Saved to Notion — open')} tone="ok" onClick={() => window.open(mark.notion_url!, '_blank')}>
                <CloudCheck size={20} />
              </IconButton>
            ) : (
              <IconButton label={t('Save to Notion')} onClick={save} disabled={busy}>
                <CloudUpload size={20} />
              </IconButton>
            ))}
          <IconButton
            label={confirmDelete ? t('Confirm delete') : t('Delete')}
            tone={confirmDelete ? 'danger' : 'plain'}
            onClick={() => {
              if (confirmDelete) props.onDelete();
              else {
                setConfirmDelete(true);
                setTimeout(() => setConfirmDelete(false), 2500);
              }
            }}
          >
            {confirmDelete ? <Check size={20} /> : <Trash2 size={20} />}
          </IconButton>
          <IconButton label={t('Close')} onClick={props.onClose}>
            <X size={22} />
          </IconButton>
        </div>
      </SheetHeader>

      <SheetBody bodyRef={body}>
        {messages.map((m) => (
          <Fragment key={m.id}>
            {m.role === 'assistant' ? (
              <div className="my-2">
                <Tools tools={m.tools} />
                <Answer text={m.text} visuals={m.visuals ?? []} streaming={false} />
              </div>
            ) : m.text === READ_NEXT ? (
              <div className="my-3 flex justify-end" aria-label={t('Asked what to read next')}>
                <span className="grid size-9 place-items-center rounded-full bg-line/60 text-muted">
                  <Compass size={18} />
                </span>
              </div>
            ) : m.text ? (
              <div className="my-3 flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-md bg-line/60 px-3.5 py-2 text-[0.95rem] whitespace-pre-wrap">
                  {m.text}
                </div>
              </div>
            ) : null}
          </Fragment>
        ))}
        {live && (
          <div className="my-2">
            <Tools tools={live.tools} live />
            {live.text ? (
              <Answer text={live.text} visuals={live.visuals} streaming />
            ) : (
              <span className="dots" aria-label={t('Thinking')}>
                <i />
                <i />
                <i />
              </span>
            )}
          </div>
        )}
        {failed && (
          <div className="my-3 flex items-center justify-center gap-2 text-sm text-red-500" role="alert">
            <TriangleAlert size={20} className="shrink-0" />
            {t(failed === 'notion-reconnect' ? 'Notion is no longer connected. Connect it again in setup.' : 'Something went wrong')}
          </div>
        )}
      </SheetBody>

      <SheetFooter>
        {fresh && <div className="mb-2 flex px-1">{quote}</div>}
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim() || fresh) void send(draft.trim());
          }}
        >
          {!fresh && (
            <IconButton
              label={t('What to read next')}
              disabled={!hasAnswer || busy}
              onClick={() => void send(READ_NEXT, 'next')}
              className="bg-line/50"
            >
              <Compass size={20} />
            </IconButton>
          )}
          <textarea
            rows={1}
            value={draft}
            aria-label={t('Message')}
            placeholder={fresh ? t('Leave empty to explain selection') : undefined}
            enterKeyHint="send"
            onChange={(e) => {
              setDraft(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 132)}px`;
            }}
            onFocus={props.onInputFocus}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            className="min-h-11 flex-1 rounded-3xl bg-line/50 px-4 py-2.5 text-base leading-6 placeholder:text-muted/80"
          />
          <button
            type="submit"
            aria-label={fresh && !draft.trim() ? t('Explain selection') : t('Send')}
            disabled={busy || thread === null || (!fresh && !draft.trim())}
            className={`grid size-11 shrink-0 place-items-center rounded-full transition-opacity disabled:opacity-25 ${fresh && !draft.trim() ? 'bg-drill text-white' : 'bg-ink text-surface'}`}
          >
            {fresh && !draft.trim() ? <Sparkles size={20} /> : <ArrowUp size={20} />}
          </button>
        </form>
      </SheetFooter>
    </>
  );
}
