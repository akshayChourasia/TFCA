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
export function AddSheetButtons({ issueId, toAdd }: { issueId: string; toAdd: number }) {
  const { pending, error, run } = useRun();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        disabled={pending}
        onClick={() => run(() => addBlankPages(issueId, 4))}
        className="rounded border bg-white px-3 py-1.5 text-sm font-medium hover:bg-neutral-50 disabled:opacity-50"
        title="One more printed sheet: 4 empty pages before the back cover"
      >
        + Add 4 pages
      </button>
      {toAdd > 0 && (
        <button
          disabled={pending}
          onClick={() => run(() => addBlankPages(issueId, toAdd))}
          className="rounded bg-amber-500 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          Add {toAdd} empty page{toAdd > 1 ? "s" : ""} to reach a multiple of 4
        </button>
      )}
      {error && <span className="text-sm text-rose-700">{error}</span>}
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
    <div className="rounded-lg border bg-white p-4 text-sm">
      <h2 className="font-semibold">Filler tray</h2>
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
                className="shrink-0 rounded bg-[#1d2b4f] px-2 py-1 text-xs font-semibold text-white disabled:opacity-50"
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
