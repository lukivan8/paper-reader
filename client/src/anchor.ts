// Text-quote anchoring: a mark is stored as character offsets into the paper's
// text plus the exact quote and its surroundings, so it can be re-found.

export type Anchor = { start: number; end: number; exact: string; prefix: string; suffix: string };

const mathOf = (node: Node | null): Element | null => {
  const el = node instanceof Element ? node : (node?.parentElement ?? null);
  return el?.closest('math') ?? null;
};

/** Grow a range so it never starts or ends inside a formula. */
export function snapRange(range: Range): Range {
  const r = range.cloneRange();
  const startMath = mathOf(r.startContainer);
  if (startMath) r.setStartBefore(startMath);
  const endMath = mathOf(r.endContainer);
  if (endMath) r.setEndAfter(endMath);
  return r;
}

export function rangeToAnchor(root: HTMLElement, range: Range): Anchor {
  const pre = document.createRange();
  pre.selectNodeContents(root);
  pre.setEnd(range.startContainer, range.startOffset);
  const start = pre.toString().length;
  const end = start + range.toString().length;
  const text = root.textContent ?? '';
  return {
    start,
    end,
    exact: text.slice(start, end),
    prefix: text.slice(Math.max(0, start - 160), start),
    suffix: text.slice(end, end + 160),
  };
}

function offsetsToRange(root: HTMLElement, start: number, end: number): Range | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let pos = 0;
  let started = false;
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const len = (node as Text).data.length;
    if (!started && start < pos + len) {
      range.setStart(node, start - pos);
      started = true;
    }
    if (started && end <= pos + len) {
      range.setEnd(node, end - pos);
      return range;
    }
    pos += len;
  }
  return null;
}

export function anchorToRange(root: HTMLElement, a: Anchor, text = root.textContent ?? ''): Range | null {
  if (text.slice(a.start, a.end) === a.exact) return offsetsToRange(root, a.start, a.end);
  // The stored offsets drifted: find the quote again, preferring the hit whose
  // preceding text matches, then the one closest to where it used to be.
  let best = -1;
  let bestScore = Infinity;
  for (let i = text.indexOf(a.exact); i !== -1; i = text.indexOf(a.exact, i + 1)) {
    const prefixOk = a.prefix && text.slice(Math.max(0, i - a.prefix.length), i) === a.prefix;
    const score = (prefixOk ? 0 : 1e9) + Math.abs(i - a.start);
    if (score < bestScore) {
      best = i;
      bestScore = score;
    }
  }
  return best === -1 ? null : offsetsToRange(root, best, best + a.exact.length);
}

/** The passage as readable text, with formulas as LaTeX instead of MathML soup. */
export function passageText(range: Range): string {
  const frag = range.cloneContents();
  for (const m of Array.from(frag.querySelectorAll('math'))) {
    const tex = m.getAttribute('alttext');
    m.replaceWith(document.createTextNode(tex ? ` $${tex}$ ` : (m.textContent ?? '')));
  }
  return (frag.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function sectionOf(range: Range): string {
  const el =
    range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
  const heading = el?.closest('section')?.querySelector('h2, h3, h4, h5, h6');
  if (!heading) return '';
  const clone = heading.cloneNode(true) as Element;
  for (const m of Array.from(clone.querySelectorAll('math'))) m.replaceWith(m.getAttribute('alttext') ?? '');
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function rangeHit(range: Range, x: number, y: number): boolean {
  for (const r of Array.from(range.getClientRects())) {
    if (x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2) return true;
  }
  return false;
}
