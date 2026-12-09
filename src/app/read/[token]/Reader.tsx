"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

export type ReaderPage = { number: number; title: string; node: ReactNode };

const PAGE_W = (210 * 96) / 25.4;
const PAGE_H = (297 * 96) / 25.4;

/** Scales a full-size A4 page to the space it has. */
function Fit({ children, maxW, maxH }: { children: ReactNode; maxW: number; maxH: number }) {
  const scale = Math.max(0.1, Math.min(maxW / PAGE_W, maxH / PAGE_H));
  return (
    <div style={{ width: PAGE_W * scale, height: PAGE_H * scale, overflow: "hidden" }} className="shrink-0 bg-white shadow-2xl">
      <div style={{ width: PAGE_W, height: PAGE_H, transform: `scale(${scale})`, transformOrigin: "top left" }}>{children}</div>
    </div>
  );
}

/** Spreads as printed: the cover alone, then 2–3, 4–5… The last page stands alone when the count is even. */
function spreadsOf(n: number) {
  const out: number[][] = [[1]];
  for (let i = 2; i <= n; i += 2) out.push(i + 1 <= n ? [i, i + 1] : [i]);
  return out;
}

export function Reader({ title, orgName, logoUrl, pages, contents }: { title: string; orgName: string; logoUrl?: string; pages: ReaderPage[]; contents: { title: string; page: number }[] }) {
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [current, setCurrent] = useState(1);
  const [showContents, setShowContents] = useState(false);
  const spread = size.w >= 900;

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    let first = true;
    const ro = new ResizeObserver(([e]) => {
      setSize({ w: e.contentRect.width, h: e.contentRect.height });
      // Deep links: #p7 opens page 7. Read once, when the pages first appear.
      if (first) {
        first = false;
        const m = /^#p(\d+)$/.exec(window.location.hash);
        if (m) setCurrent(Math.min(pages.length, Math.max(1, Number(m[1]))));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [pages.length]);

  const views = spread ? spreadsOf(pages.length) : pages.map((p) => [p.number]);
  const at = Math.max(0, views.findIndex((v) => v.includes(current)));
  const go = useCallback(
    (i: number) => {
      const v = views[Math.min(views.length - 1, Math.max(0, i))];
      setCurrent(v[0]);
      history.replaceState(null, "", `#p${v[0]}`);
    },
    [views],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "PageDown") go(at + 1);
      if (e.key === "ArrowLeft" || e.key === "PageUp") go(at - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [at, go]);

  const shown = views[at] ?? [];
  const maxW = spread ? (size.w - 32) / 2 : size.w - 16;
  const label = shown.length > 1 ? `Pages ${shown[0]}–${shown[1]}` : `Page ${shown[0]}`;

  return (
    <div className="flex h-dvh flex-col bg-neutral-800 text-white">
      <header className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
        {logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="" className="h-9 w-9 shrink-0 rounded bg-white object-contain p-0.5" />
        )}
        <div className="mr-auto min-w-0">
          <div className="truncate font-semibold">{title}</div>
          <div className="truncate text-xs text-white/60">{orgName}</div>
        </div>
        <button className="rounded border border-white/30 px-3 py-1.5" onClick={() => setShowContents(!showContents)} aria-expanded={showContents}>
          Contents
        </button>
      </header>
      {showContents && (
        <nav aria-label="Contents" className="max-h-72 overflow-auto border-y border-white/10 bg-neutral-900 px-4 py-2 text-sm">
          <ul>
            {contents.map((c) => (
              <li key={c.page}>
                <button
                  className="flex w-full justify-between gap-4 py-1.5 text-left hover:text-amber-200"
                  onClick={() => {
                    go(views.findIndex((v) => v.includes(c.page)));
                    setShowContents(false);
                  }}
                >
                  <span>{c.title}</span>
                  <span className="text-white/50">{c.page}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <main ref={stage} className="relative flex min-h-0 flex-1 items-center justify-center gap-0 px-2" aria-live="polite" aria-label={label}>
        {size.w > 0 &&
          shown.map((n) => (
            <div key={n} aria-label={`Page ${n}`} role="group">
              <Fit maxW={maxW} maxH={size.h - 16}>{pages[n - 1]?.node}</Fit>
            </div>
          ))}
        <button aria-label="Previous page" disabled={at === 0} onClick={() => go(at - 1)} className="absolute inset-y-0 left-0 w-1/4 cursor-w-resize disabled:cursor-default" />
        <button aria-label="Next page" disabled={at >= views.length - 1} onClick={() => go(at + 1)} className="absolute inset-y-0 right-0 w-1/4 cursor-e-resize disabled:cursor-default" />
      </main>
      <footer className="flex items-center justify-center gap-4 px-4 py-2 text-sm">
        <button disabled={at === 0} onClick={() => go(at - 1)} className="rounded px-3 py-1 disabled:opacity-30">‹ Prev</button>
        <span className="tabular-nums" role="status">{label} of {pages.length}</span>
        <button disabled={at >= views.length - 1} onClick={() => go(at + 1)} className="rounded px-3 py-1 disabled:opacity-30">Next ›</button>
      </footer>
    </div>
  );
}
