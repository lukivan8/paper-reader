import { DndContext, type DragEndEvent, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS as DndCSS } from '@dnd-kit/utilities';
import {
  BookOpen,
  Check,
  Circle,
  CircleCheck,
  ClipboardPaste,
  Clock,
  FileX,
  GripVertical,
  Library as LibraryIcon,
  ListOrdered,
  ListPlus,
  ListX,
  LoaderCircle,
  NotebookPen,
  Plus,
  Settings,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ago, api, ApiError, ARXIV_RE, paperDate, type PaperSummary, type Status } from './api';
import { t } from './i18n';
import { IconButton } from './Sheet';

/** Something to open on an empty shelf; all three are CC BY and have good HTML versions. */
const STARTERS = [
  ['2201.11903', 'Chain-of-Thought Prompting Elicits Reasoning in Large Language Models'],
  ['2210.03629', 'ReAct: Synergizing Reasoning and Acting in Language Models'],
  ['2305.18290', 'Direct Preference Optimization: Your Language Model is Secretly a Reward Model'],
] as const;

type Tab = 'list' | 'all';

const STATUS_ICON: Record<Status, typeof Circle> = { 'to read': Circle, reading: BookOpen, done: CircleCheck };
const STATUS_TONE: Record<Status, string> = { 'to read': 'text-muted', reading: 'text-mark', done: 'text-drill' };

/** Year, reading status, time since last opened, and how much is marked up. */
function Meta({ paper, showStatus, place }: { paper: PaperSummary; showStatus?: boolean; place?: number }) {
  const date = paperDate(paper.id);
  const opened = paper.opened_at > paper.added_at;
  const StatusIcon = STATUS_ICON[paper.status];
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
      {(showStatus || paper.status === 'done') && (
        <StatusIcon size={14} className={STATUS_TONE[paper.status]} aria-label={t(paper.status)} />
      )}
      {place !== undefined && (
        <span className="flex items-center gap-0.5 tabular-nums" aria-label={`${t('Number on the reading list')}: ${place}`}>
          <ListOrdered size={12} />
          {place}
        </span>
      )}
      {date && <span className="font-semibold text-ink">{date.label}</span>}
      <span className="tabular-nums">{paper.id}</span>
      {opened && (
        <span className="flex items-center gap-1" aria-label={`${t('Last opened')}: ${ago(paper.opened_at)}`}>
          <Clock size={12} />
          {ago(paper.opened_at)}
        </span>
      )}
      {paper.has_notes > 0 && <NotebookPen size={14} aria-label={t('Has notes')} />}
      {paper.highlights > 0 && (
        <span className="flex items-center gap-1">
          <i className="size-2 rounded-full bg-mark" />
          {paper.highlights}
        </span>
      )}
      {paper.drills > 0 && (
        <span className="flex items-center gap-1">
          <i className="size-2 rounded-full bg-drill" />
          {paper.drills}
        </span>
      )}
    </span>
  );
}

/**
 * Horizontal swipe on a row. Vertical movement is left to the page scroll; a
 * swipe only commits past 90px, and the tap that would follow it is swallowed.
 */
function useSwipe(onRight: () => void, onLeft: () => void) {
  const [dx, setDx] = useState(0);
  const gesture = useRef<{ x: number; y: number; horizontal: boolean } | null>(null);
  const swiped = useRef(false);

  const end = (commit: boolean) => {
    const g = gesture.current;
    gesture.current = null;
    if (g?.horizontal) {
      swiped.current = true;
      setTimeout(() => (swiped.current = false), 50);
      if (commit && dx > 90) onRight();
      else if (commit && dx < -90) onLeft();
    }
    setDx(0);
  };

  const handlers = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if ((e.target as Element).closest('[data-grip]')) return;
      gesture.current = { x: e.clientX, y: e.clientY, horizontal: false };
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const g = gesture.current;
      if (!g) return;
      const mx = e.clientX - g.x;
      const my = e.clientY - g.y;
      if (!g.horizontal) {
        if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) gesture.current = null;
        else if (Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.5) {
          g.horizontal = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }
      }
      if (g.horizontal) setDx(Math.max(-160, Math.min(160, mx)));
    },
    onPointerUp: () => end(true),
    onPointerCancel: () => end(false),
  };
  return { dx, active: gesture.current !== null, swiped, handlers };
}

/** One reading-list row: drag the grip to reorder, swipe left for done, right to drop from the list. */
function ListRow(props: {
  paper: PaperSummary;
  index: number;
  onOpen: () => void;
  onDone: () => void;
  onRemove: () => void;
}) {
  const { paper } = props;
  const sortable = useSortable({ id: paper.id });
  const swipe = useSwipe(props.onRemove, props.onDone);
  const done = paper.status === 'done';
  return (
    <li
      ref={sortable.setNodeRef}
      style={{
        transform: DndCSS.Transform.toString(sortable.transform),
        transition: sortable.transition,
        zIndex: sortable.isDragging ? 10 : undefined,
      }}
      className="relative overflow-hidden rounded-2xl"
    >
      <div
        className={`absolute inset-0 flex items-center justify-between px-5 ${swipe.dx < 0 ? 'bg-drill/25 text-drill' : 'bg-line text-muted'}`}
        aria-hidden
      >
        <ListX size={22} />
        {done ? <Circle size={22} /> : <Check size={22} />}
      </div>
      <div
        style={{ transform: `translateX(${swipe.dx}px)`, transition: swipe.active ? 'none' : 'transform 200ms ease' }}
        className={`relative flex touch-pan-y items-stretch rounded-2xl border border-line bg-raised ${sortable.isDragging ? 'shadow-xl' : ''}`}
        {...swipe.handlers}
      >
        <button
          type="button"
          onClick={() => !swipe.swiped.current && props.onOpen()}
          className={`flex min-w-0 flex-1 items-start gap-3 py-3.5 pl-4 text-left ${done ? 'opacity-55' : ''}`}
        >
          <span className="w-6 shrink-0 pt-0.5 text-right font-semibold text-muted tabular-nums">{props.index + 1}</span>
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 font-serif text-[1.05rem] leading-snug">{paper.title}</span>
            <Meta paper={paper} showStatus />
          </span>
        </button>
        <button
          type="button"
          data-grip
          aria-label={t('Drag to reorder')}
          title={t('Drag to reorder')}
          className="grid w-12 shrink-0 touch-none place-items-center text-muted"
          {...sortable.attributes}
          {...sortable.listeners}
        >
          <GripVertical size={20} />
        </button>
      </div>
    </li>
  );
}

/**
 * One row of the latest-first view: swipe left to put the paper on the
 * reading list (or take it off), swipe right to reveal a delete button that
 * has to be tapped to confirm.
 */
function PaperRow(props: {
  paper: PaperSummary;
  place?: number;
  onOpen: () => void;
  onToggleList: () => void;
  onDelete: () => void;
}) {
  const { paper } = props;
  const [confirming, setConfirming] = useState(false);
  const swipe = useSwipe(
    () => setConfirming(true),
    () => {
      setConfirming(false);
      props.onToggleList();
    },
  );
  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(timer);
  }, [confirming]);

  const inList = props.place !== undefined;
  const offset = swipe.active || swipe.dx !== 0 ? swipe.dx : confirming ? 92 : 0;
  return (
    <li className="relative overflow-hidden rounded-2xl">
      <div
        className={`absolute inset-0 flex items-center justify-between px-5 ${offset < 0 ? (inList ? 'bg-line text-muted' : 'bg-drill/25 text-drill') : 'bg-red-500/15 text-red-500'}`}
      >
        {confirming ? (
          <button
            type="button"
            aria-label={t('Confirm delete')}
            title={t('Confirm delete')}
            onClick={props.onDelete}
            className="-ml-1.5 grid size-12 place-items-center rounded-full bg-red-500 text-white"
          >
            <Trash2 size={20} />
          </button>
        ) : (
          <Trash2 size={22} aria-hidden />
        )}
        {inList ? <ListX size={22} aria-hidden /> : <ListPlus size={22} aria-hidden />}
      </div>
      <div
        style={{ transform: `translateX(${offset}px)`, transition: swipe.active ? 'none' : 'transform 200ms ease' }}
        className="relative touch-pan-y rounded-2xl border border-line bg-raised"
        {...swipe.handlers}
      >
        <button
          type="button"
          onClick={() => {
            if (swipe.swiped.current) return;
            if (confirming) setConfirming(false);
            else props.onOpen();
          }}
          className="block w-full px-4 py-3.5 text-left"
        >
          <span className="line-clamp-2 font-serif text-[1.05rem] leading-snug">{paper.title}</span>
          <Meta paper={paper} place={props.place} />
        </button>
      </div>
    </li>
  );
}

export function Library(props: { onOpen: (id: string) => void; onSetup: () => void; incoming?: string }) {
  const [papers, setPapers] = useState<PaperSummary[] | null>(null);
  const [tab, setTab] = useState<Tab>('all');
  const [input, setInput] = useState(props.incoming ?? '');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<null | 'bad' | 'no-html'>(null);
  const started = useRef(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const load = () => api.papers().then(setPapers).catch(() => setPapers([]));
  useEffect(() => void load(), []);

  const add = async (value: string) => {
    if (adding || !value.trim()) return;
    if (!ARXIV_RE.test(value)) return setError('bad');
    setAdding(true);
    setError(null);
    try {
      const { id } = await api.addPaper(value);
      props.onOpen(id);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'no-html' ? 'no-html' : 'bad');
      setAdding(false);
    }
  };

  // Shared into the app (Android share sheet): add straight away.
  useEffect(() => {
    if (props.incoming && !started.current) {
      started.current = true;
      void add(props.incoming);
    }
  });

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      setInput(text.trim());
      void add(text);
    } catch {
      setError('bad');
    }
  };

  const patch = (id: string, change: Partial<PaperSummary>) =>
    setPapers((ps) => ps?.map((p) => (p.id === id ? { ...p, ...change } : p)) ?? ps);

  const queue = (papers ?? []).filter((p) => p.list_pos !== null).sort((a, b) => a.list_pos! - b.list_pos!);

  const toggleDone = (p: PaperSummary) => {
    const status: Status = p.status === 'done' ? (p.opened_at > p.added_at ? 'reading' : 'to read') : 'done';
    patch(p.id, { status });
    void api.updatePaper(p.id, { status }).catch(load);
  };

  const setInList = (p: PaperSummary, inList: boolean) => {
    patch(p.id, { list_pos: inList ? (queue.at(-1)?.list_pos ?? 0) + 1 : null });
    void api.updatePaper(p.id, { inList }).catch(load);
  };

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const ids = queue.map((p) => p.id);
    const order = arrayMove(ids, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id)));
    setPapers((ps) => ps?.map((p) => (order.includes(p.id) ? { ...p, list_pos: order.indexOf(p.id) + 1 } : p)) ?? ps);
    void api.reorder(order).catch(load);
  };

  return (
    <main className="mx-auto min-h-dvh max-w-2xl px-4 pt-[calc(1.25rem+env(safe-area-inset-top,0px))] pb-10">
      <form
        key={error ?? 'ok'}
        onSubmit={(e) => {
          e.preventDefault();
          void add(input);
        }}
        className={`flex items-center gap-1 rounded-full border bg-raised p-1 pl-5 shadow-sm ${error ? 'shake border-red-400' : 'border-line'}`}
      >
        <input
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setError(null);
          }}
          aria-label={t('arXiv link or ID')}
          placeholder="arxiv.org/abs/…"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          className="h-11 min-w-0 flex-1 text-base placeholder:text-muted/70"
        />
        {error === 'no-html' && <FileX size={20} className="mr-1 text-red-500" aria-label={t('This paper has no HTML version')} />}
        {!input && navigator.clipboard && (
          <IconButton label={t('Paste')} onClick={paste}>
            <ClipboardPaste size={20} />
          </IconButton>
        )}
        <button
          type="submit"
          aria-label={t('Add paper')}
          title={t('Add paper')}
          disabled={adding || !input.trim()}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-surface disabled:opacity-25"
        >
          {adding ? <LoaderCircle size={20} className="animate-spin" /> : <Plus size={22} />}
        </button>
      </form>

      <div className="relative mt-4 flex justify-center">
        <div className="flex rounded-full bg-line/50 p-0.5" role="tablist">
          {(
            [
              ['all', LibraryIcon, t('All papers, latest first')],
              ['list', ListOrdered, t('Reading list')],
            ] as const
          ).map(([value, Icon, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              aria-label={label}
              title={label}
              onClick={() => setTab(value)}
              className={`flex h-10 items-center gap-1.5 rounded-full px-5 transition-colors ${tab === value ? 'bg-raised text-ink shadow-sm' : 'text-muted'}`}
            >
              <Icon size={20} />
              <span className="text-xs tabular-nums">{value === 'list' ? queue.length : (papers?.length ?? 0)}</span>
            </button>
          ))}
        </div>
        <IconButton label={t('Setup')} onClick={props.onSetup} className="absolute right-0">
          <Settings size={20} />
        </IconButton>
      </div>

      {tab === 'list' ? (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={queue.map((p) => p.id)} strategy={verticalListSortingStrategy}>
            <ul className="m-0 mt-4 grid list-none gap-2 p-0">
              {queue.map((p, i) => (
                <ListRow
                  key={p.id}
                  paper={p}
                  index={i}
                  onOpen={() => props.onOpen(p.id)}
                  onDone={() => toggleDone(p)}
                  onRemove={() => setInList(p, false)}
                />
              ))}
            </ul>
          </SortableContext>
          {papers && queue.length === 0 && (
            <div className="grid place-items-center py-16 text-line">
              <ListOrdered size={36} />
            </div>
          )}
        </DndContext>
      ) : (
        <ul className="m-0 mt-4 grid list-none gap-2 p-0">
          {papers?.map((p) => (
            <PaperRow
              key={p.id}
              paper={p}
              place={p.list_pos !== null ? queue.findIndex((x) => x.id === p.id) + 1 : undefined}
              onOpen={() => props.onOpen(p.id)}
              onToggleList={() => setInList(p, p.list_pos === null)}
              onDelete={async () => {
                await api.deletePaper(p.id);
                localStorage.removeItem(`scroll:${p.id}`);
                void load();
              }}
            />
          ))}
          {papers?.length === 0 && (
            <li className="px-2 pt-8">
              <p className="m-0 mb-3 text-center text-sm text-muted">{t('Paste an arXiv link above, or start with one of these')}</p>
              <ul className="m-0 grid list-none gap-2 p-0">
                {STARTERS.map(([id, title]) => (
                  <li key={id}>
                    <button
                      type="button"
                      disabled={adding}
                      onClick={() => {
                        setInput(id);
                        void add(id);
                      }}
                      className="block w-full rounded-2xl border border-line bg-raised px-4 py-3.5 text-left font-serif text-[1.05rem] leading-snug disabled:opacity-50"
                    >
                      {title}
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          )}
        </ul>
      )}
    </main>
  );
}
