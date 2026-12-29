const OPEN = '```visual';

/**
 * Agents reached over ACP have no drawing tool, so they write a drawing as a
 * ```visual block. This splits the stream: prose goes to `text` as it arrives,
 * each finished block goes to `visual`.
 */
export function visualFence(text: (t: string) => void, visual: (html: string) => void) {
  let buffer = '';
  let inside = false;

  const drain = (end: boolean) => {
    for (;;) {
      if (!inside) {
        const at = buffer.indexOf(OPEN);
        if (at === -1) {
          // Hold back a tail that could still turn into an opening fence.
          let keep = 0;
          if (!end) {
            for (let n = Math.min(OPEN.length - 1, buffer.length); n > 0 && !keep; n--) if (OPEN.startsWith(buffer.slice(-n))) keep = n;
          }
          const ready = buffer.slice(0, buffer.length - keep);
          if (ready) text(ready);
          buffer = buffer.slice(buffer.length - keep);
          return;
        }
        if (at > 0) text(buffer.slice(0, at));
        buffer = buffer.slice(at + OPEN.length);
        inside = true;
      }
      const close = buffer.indexOf('\n```');
      if (close === -1 && !end) return;
      const html = (close === -1 ? buffer : buffer.slice(0, close)).trim();
      buffer = close === -1 ? '' : buffer.slice(close + 4);
      inside = false;
      if (html) visual(html);
    }
  };

  return {
    push(delta: string) {
      buffer += delta;
      drain(false);
    },
    end: () => drain(true),
  };
}
