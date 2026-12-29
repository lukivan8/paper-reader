import { memo, useEffect, useRef, useState } from 'react';

// The drawing is model-written markup, so it runs in a sandboxed frame with its
// own origin and a policy that blocks every network request. It reports its
// height so the frame fits the content.
const SHELL = (html: string) => `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:">
<style>
:root{color-scheme:light dark;--ink:light-dark(#1c1b19,#ecebe6);--muted:light-dark(#7b776d,#98958c);--line:light-dark(#d9d3c5,#3b3b43);--surface:light-dark(#ffffff,#212126);--a1:light-dark(#16a34a,#4ade80);--a2:light-dark(#ca8a04,#facc15);--a3:light-dark(#2563eb,#60a5fa);--a4:light-dark(#dc2626,#f87171)}
html,body{margin:0;background:transparent;color:var(--ink);font:15px/1.45 system-ui,-apple-system,'Noto Sans',sans-serif;overflow:hidden}
body{padding:6px 2px}
svg{display:block;max-width:100%;height:auto;margin:0 auto}
button,input,select{font:inherit;color:inherit}
button{min-height:40px;padding:0 14px;border-radius:999px;border:1px solid var(--line);background:var(--surface)}
</style></head><body>${html}
<script>
(function(){var send=function(){parent.postMessage({paperReaderVisual:true,height:Math.ceil(document.documentElement.getBoundingClientRect().height)},'*')};
new ResizeObserver(send).observe(document.documentElement);addEventListener('load',send);send();})();
</script></body></html>`;

export const Visual = memo(function Visual({ html }: { html: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(180);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !e.data?.paperReaderVisual) return;
      const h = Number(e.data.height);
      if (h > 0) setHeight(Math.min(h, 900));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  return (
    <iframe
      ref={frame}
      title="Drawing"
      sandbox="allow-scripts"
      srcDoc={SHELL(html)}
      style={{ height }}
      className="my-3 block w-full rounded-xl border border-line bg-raised"
    />
  );
});
