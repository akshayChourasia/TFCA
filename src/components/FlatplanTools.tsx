"use client";

import { useState, useTransition } from "react";
import { addBlankPages, addPage, fillPage } from "@/app/(studio)/actions";

function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError((e as Error).message);
      }
    });
  return { pending, error, run };
}

/** "+ Add 4 pages" and "Balance to a multiple of 4". */
export function AddSheetButtons({ issueId, toAdd, hero }: { issueId: string; toAdd: number; hero?: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        disabled={pending}
        onClick={() => run(() => addBlankPages(issueId, 4))}
        className={`rounded px-3 py-2 text-sm font-bold disabled:opacity-50 ${hero ? "bg-white text-primary shadow-md hover:bg-surface-low" : "border bg-white hover:bg-neutral-50"}`}
        title="One more printed sheet: 4 empty pages before the back cover"
      >
        + Add 4 pages
      </button>
      {toAdd > 0 && (
        <button
          disabled={pending}
          onClick={() => run(() => addBlankPages(issueId, toAdd))}
          className="rounded border border-secondary-container/40 bg-secondary-container/20 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          Add {toAdd} empty page{toAdd > 1 ? "s" : ""} to reach a multiple of 4
        </button>
      )}
      {error && <span className={`text-sm ${hero ? "text-danger-container" : "text-rose-700"}`}>{error}</span>}
    </div>
  );
}

type Filler = { key: string; name: string; description: string; templateKey: string };

/** Ready-made pages to plug gaps; fills an empty page, or adds one before the back cover. */
export function FillerTray(props: {
  issueId: string;
  fillers: Filler[];
  emptyPages: { id: string; label: string }[];
  beforeBackCover: number | null;
}) {
  const { pending, error, run } = useRun();
  const [target, setTarget] = useState(props.emptyPages[0]?.id ?? "new");
  return (
    <div className="card p-4 text-sm">
      <h2 className="font-bold text-primary">Filler tray</h2>
      <p className="mt-1 text-neutral-600">Ready-made pages for gaps.</p>
      <label className="mt-3 block text-xs text-neutral-600">
        Put it on
        <select value={target} onChange={(e) => setTarget(e.target.value)} className="mt-1 block w-full rounded border px-2 py-1 text-sm">
          {props.emptyPages.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
          <option value="new">A new page before the back cover</option>
        </select>
      </label>
      <ul className="mt-3 space-y-2">
        {props.fillers.map((f) => (
          <li key={f.key} className="rounded border p-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-medium">{f.name}</div>
                <div className="text-xs text-neutral-600">{f.description}</div>
              </div>
              <button
                disabled={pending}
                className="shrink-0 rounded bg-[#1b365d] px-2 py-1 text-xs font-semibold text-white disabled:opacity-50"
                onClick={() =>
                  run(async () => {
                    let pageId = target;
                    if (target === "new") pageId = await addPage(props.issueId, f.templateKey, props.beforeBackCover);
                    await fillPage(pageId, f.key);
                  })
                }
              >
                Insert
              </button>
            </div>
          </li>
        ))}
      </ul>
      {error && <div className="mt-2 text-rose-700">{error}</div>}
    </div>
  );
}
