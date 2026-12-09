"use client";

import { useState, useTransition } from "react";
import { saveHouseStyle } from "@/app/(studio)/editorial-actions";
import { applyHouseStyle, type StyleRule } from "@/lib/editorial";
import { Flagged } from "@/components/EditorialDesk";

type Row = { key: number; id?: string; find: string; replace: string; note: string };

/** Township spelling rules, a live tester, and the built-in punctuation rules. */
export function StyleGuideEditor({ rules, canEdit }: { rules: StyleRule[]; canEdit: boolean }) {
  const [rows, setRows] = useState<Row[]>(() => rules.map((r, i) => ({ key: i, ...r })));
  const [nextKey, setNextKey] = useState(rules.length);
  const [sample, setSample] = useState("हम ट्रेज़र फैंटेसी में रहते हैं . यहाँ  सब मिलकर त्योहार मनाते हैं.");
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const active: StyleRule[] = rows.filter((r) => r.find.trim()).map((r) => ({ id: r.id ?? String(r.key), find: r.find.trim(), replace: r.replace.trim(), note: r.note }));
  const result = applyHouseStyle(sample, active);
  const set = (key: number, patch: Partial<Row>) => {
    setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setMsg(null);
  };
  const input = "w-full rounded border px-2 py-1.5";
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <section className="card p-4 text-sm">
        <h2 className="font-bold text-primary">Township spellings</h2>
        <p className="mt-1 text-neutral-600">
          Whole words or phrases that should always be written one way, such as your township&apos;s name. &ldquo;Apply house style&rdquo; on the desk fixes them.
        </p>
        <table className="mt-3 w-full">
          <thead className="text-left text-xs text-neutral-500">
            <tr>
              <th className="pb-1">Instead of</th>
              <th className="pb-1">Write</th>
              <th className="pb-1">Reason shown to editors</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="pr-2 pb-2"><input aria-label="Instead of" className={input} value={r.find} disabled={!canEdit} onChange={(e) => set(r.key, { find: e.target.value })} /></td>
                <td className="pr-2 pb-2"><input aria-label="Write" className={input} value={r.replace} disabled={!canEdit} onChange={(e) => set(r.key, { replace: e.target.value })} /></td>
                <td className="pr-2 pb-2"><input aria-label="Reason" className={input} value={r.note} disabled={!canEdit} onChange={(e) => set(r.key, { note: e.target.value })} /></td>
                <td className="pb-2">
                  {canEdit && (
                    <button className="text-rose-700 underline" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>
                      Remove
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="py-3 text-neutral-500">No township spellings yet.</td>
              </tr>
            )}
          </tbody>
        </table>
        {canEdit ? (
          <div className="mt-2 flex items-center gap-3">
            <button
              className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5"
              onClick={() => {
                setRows([...rows, { key: nextKey, find: "", replace: "", note: "" }]);
                setNextKey(nextKey + 1);
              }}
            >
              + Add spelling
            </button>
            <button
              className="rounded bg-[#1b365d] px-4 py-1.5 font-semibold text-white disabled:opacity-50"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  try {
                    await saveHouseStyle(rows.filter((r) => r.find.trim()).map(({ id, find, replace, note }) => ({ id, find, replace, note })));
                    setMsg({ ok: true, text: "Style guide saved" });
                  } catch (e) {
                    setMsg({ ok: false, text: (e as Error).message });
                  }
                })
              }
            >
              Save style guide
            </button>
            {msg && <span className={msg.ok ? "text-emerald-700" : "text-rose-700"}>{msg.text}</span>}
          </div>
        ) : (
          <p className="mt-2 text-xs text-neutral-500">Only chief editors, proofreaders and admins can change the style guide.</p>
        )}

        <h2 className="mt-6 font-bold text-primary">Built-in punctuation rules</h2>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-neutral-700">
          <li><mark className="rounded-sm bg-amber-200">.</mark> A Roman full stop after Hindi text becomes a danda (।).</li>
          <li><mark className="rounded-sm bg-neutral-300">&nbsp;</mark> No space before a danda or comma, and no double spaces.</li>
          <li><mark className="rounded-sm bg-rose-200">शब्द</mark> Township spellings from the table above.</li>
        </ul>
      </section>

      <section className="card p-4 text-sm">
        <h2 className="font-bold text-primary">Try it</h2>
        <textarea aria-label="Sample text" value={sample} onChange={(e) => setSample(e.target.value)} rows={5} className="mt-2 w-full rounded border p-2 font-serif" />
        <div className="mt-3 text-xs font-semibold text-neutral-500">Problems found</div>
        <div className="mt-1 whitespace-pre-wrap rounded bg-neutral-50 p-2 font-serif leading-7">
          <Flagged text={sample} rules={active} />
        </div>
        <div className="mt-3 text-xs font-semibold text-neutral-500">After &ldquo;Apply house style&rdquo; ({result.total} fixes)</div>
        <div className="mt-1 whitespace-pre-wrap rounded bg-emerald-50 p-2 font-serif leading-7" aria-label="Fixed sample">{result.text}</div>
      </section>
    </div>
  );
}
