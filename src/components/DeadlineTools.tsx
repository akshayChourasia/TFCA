"use client";

import { useState, useTransition } from "react";
import { addDeadline, addUsualSchedule, deleteDeadline, markReminded, setDeadlineDone, updateDeadline } from "@/app/(studio)/deadline-actions";
import { prettyDate } from "@/lib/deadlines";

function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      setError(null);
      try {
        await fn();
      } catch (e) {
        const msg = (e as Error).message;
        try {
          setError((JSON.parse(msg) as { message: string }[])[0]?.message ?? msg);
        } catch {
          setError(msg);
        }
      }
    });
  return { pending, error, run };
}

export type DeadlineView = {
  id: string;
  title: string;
  kind: string;
  dueOn: string;
  ownerId: string | null;
  ownerName: string | null;
  ownerPhone: string | null;
  notes: string | null;
  done: boolean;
  doneBy: string | null;
  reminded: string | null;
  label: { text: string; tone: "done" | "overdue" | "soon" | "later" };
};

const TONE = {
  done: "bg-emerald-100 text-emerald-900",
  overdue: "bg-rose-100 text-rose-800",
  soon: "bg-amber-100 text-amber-900",
  later: "bg-neutral-100 text-neutral-700",
};
const DOT = { done: "bg-emerald-500", overdue: "bg-rose-500", soon: "bg-amber-500", later: "bg-neutral-300" };

export function DeadlineRow({ d, team, canEdit, issueTitle }: { d: DeadlineView; team: { id: string; name: string }[]; canEdit: boolean; issueTitle: string }) {
  const { pending, error, run } = useRun();
  const [done, setDone] = useState(d.done);
  const msg = `Reminder for ${issueTitle}: “${d.title}” is due on ${prettyDate(d.dueOn)}.${d.notes ? ` ${d.notes}` : ""}`;
  const wa = `https://wa.me/${d.ownerPhone ? `91${d.ownerPhone.replace(/\D/g, "").slice(-10)}` : ""}?text=${encodeURIComponent(msg)}`;
  return (
    <li className={`relative card p-3 text-sm ${pending ? "opacity-60" : ""}`} aria-label={d.title}>
      <span className={`absolute -left-[31px] top-4 h-3 w-3 rounded-full ring-4 ring-[var(--background)] ${DOT[d.label.tone]}`} aria-hidden />
      <div className="flex flex-wrap items-start gap-3">
        {canEdit && (
          <input
            type="checkbox"
            className="mt-1"
            aria-label={`Done: ${d.title}`}
            checked={done}
            disabled={pending}
            onChange={(e) => {
              const on = e.target.checked;
              setDone(on);
              run(async () => {
                try {
                  await setDeadlineDone(d.id, on);
                } catch (err) {
                  setDone(!on);
                  throw err;
                }
              });
            }}
          />
        )}
        <div className="min-w-0 flex-1">
          <div className={`font-medium ${done ? "text-neutral-500 line-through" : ""}`}>{d.title}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-neutral-600">
            <span>{prettyDate(d.dueOn)}</span>
            <span className={`rounded px-1.5 py-0.5 ${TONE[done ? "done" : d.label.tone]}`}>{done ? `Done${d.doneBy ? ` by ${d.doneBy}` : ""}` : d.label.text}</span>
            {d.ownerName && <span>· {d.ownerName}</span>}
            {d.reminded && <span>· reminded {d.reminded}</span>}
          </div>
          {d.notes && <div className="mt-1 text-xs text-neutral-600">{d.notes}</div>}
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              aria-label={`Date for ${d.title}`}
              defaultValue={d.dueOn}
              className="rounded border px-1.5 py-1"
              onBlur={(e) => e.target.value && e.target.value !== d.dueOn && run(() => updateDeadline(d.id, { dueOn: e.target.value }))}
            />
            <select
              aria-label={`Owner of ${d.title}`}
              defaultValue={d.ownerId ?? ""}
              className="rounded border px-1.5 py-1"
              onChange={(e) => run(() => updateDeadline(d.id, { ownerId: e.target.value || null }))}
            >
              <option value="">No owner</option>
              {team.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            {!done && (
              <a href={wa} target="_blank" rel="noreferrer" className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-2 py-1 text-emerald-700" onClick={() => run(() => markReminded(d.id))}>
                Remind
              </a>
            )}
            <button className="text-rose-700 underline" onClick={() => confirm(`Delete “${d.title}”?`) && run(() => deleteDeadline(d.id))}>Delete</button>
          </div>
        )}
      </div>
      {error && <div className="mt-1 text-xs text-rose-700" role="alert">{error}</div>}
    </li>
  );
}

export function UsualScheduleForm({ issueId, defaultDelivery, compact }: { issueId: string; defaultDelivery: string; compact?: boolean }) {
  const { pending, error, run } = useRun();
  const [day, setDay] = useState(defaultDelivery);
  const [done, setDone] = useState<string | null>(null);
  return (
    <form
      className="card p-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const n = await addUsualSchedule(issueId, day);
          setDone(n ? `Added ${n} deadlines.` : "The usual steps are already on the schedule.");
        });
      }}
    >
      <h2 className="font-bold text-primary">{compact ? "Fill in missing usual steps" : "Start from the usual schedule"}</h2>
      {!compact && <p className="mt-1 text-neutral-600">Entries close 45 days before delivery, ads 30, editing 25, proofs 18, printer 12. Change any date after.</p>}
      <label className="mt-2 block">
        Copies delivered on
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="mt-1 block rounded border px-2 py-1.5" />
      </label>
      <button disabled={pending} className="mt-2 rounded bg-[#1b365d] px-3 py-1.5 font-semibold text-white disabled:opacity-50">
        {pending ? "Adding…" : "Add the usual schedule"}
      </button>
      {done && <div className="mt-2 text-emerald-800" role="status">{done}</div>}
      {error && <div className="mt-2 text-rose-700" role="alert">{error}</div>}
    </form>
  );
}

export function AddDeadlineForm({ issueId, team, kinds, defaultDate }: { issueId: string; team: { id: string; name: string }[]; kinds: Record<string, string>; defaultDate: string }) {
  const { pending, error, run } = useRun();
  const [v, setV] = useState({ title: "", kind: "custom", dueOn: defaultDate, ownerId: "", notes: "" });
  return (
    <form
      className="space-y-2 card p-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await addDeadline(issueId, { ...v, kind: v.kind as "custom", ownerId: v.ownerId || null });
          setV({ ...v, title: "", notes: "" });
        });
      }}
    >
      <h2 className="font-bold text-primary">Add a deadline</h2>
      <label className="block">
        What
        <input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} placeholder="e.g. Cover photo shoot" className="mt-1 block w-full rounded border px-2 py-1.5" />
      </label>
      <div className="flex flex-wrap gap-2">
        <label>
          Date
          <input type="date" value={v.dueOn} onChange={(e) => setV({ ...v, dueOn: e.target.value })} className="mt-1 block rounded border px-2 py-1.5" />
        </label>
        <label>
          Type
          <select value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value })} className="mt-1 block rounded border px-2 py-1.5">
            {Object.entries(kinds).map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </select>
        </label>
        <label>
          Owner
          <select value={v.ownerId} onChange={(e) => setV({ ...v, ownerId: e.target.value })} className="mt-1 block rounded border px-2 py-1.5">
            <option value="">No owner</option>
            {team.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </label>
      </div>
      <button disabled={pending} className="rounded bg-[#1b365d] px-3 py-1.5 font-semibold text-white disabled:opacity-50">Add</button>
      {error && <div className="text-rose-700" role="alert">{error}</div>}
    </form>
  );
}
