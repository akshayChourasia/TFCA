"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { assignEditor, placeOnPage, setAside, setSubmissionStatus } from "@/app/(studio)/submissions-actions";
import { CATEGORIES, LANGUAGES, SUBMISSION_STATUSES } from "@/lib/submissions";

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

/** Status, editor, placement and set-aside controls in the submission detail panel. */
export function SubmissionControls(props: {
  id: string;
  status: string;
  assigneeId: string | null;
  team: { id: string; name: string }[];
  pages: { id: string; label: string }[];
  placedPageId: string | null;
  phone: string | null;
  name: string;
  number: string;
}) {
  const { pending, error, run } = useRun();
  const [page, setPage] = useState(props.placedPageId ?? props.pages[0]?.id ?? "");
  const [aside, setAsideOpen] = useState(false);
  const [note, setNote] = useState("Keep for next year");
  const sel = "mt-1 block w-full rounded border px-2 py-1.5";
  const wa = props.phone
    ? `https://wa.me/91${props.phone}?text=${encodeURIComponent(`Namaste ${props.name}, thank you for your magazine entry ${props.number}. `)}`
    : null;
  return (
    <div className={`space-y-3 text-sm ${pending ? "opacity-60" : ""}`}>
      <div className="grid grid-cols-2 gap-3">
        <label>
          Status
          <select className={sel} value={props.status} disabled={pending} onChange={(e) => run(() => setSubmissionStatus(props.id, e.target.value))}>
            {Object.entries(SUBMISSION_STATUSES).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Editor
          <select
            className={sel}
            value={props.assigneeId ?? ""}
            disabled={pending}
            onChange={(e) => run(() => assignEditor(props.id, e.target.value || null))}
          >
            <option value="">Not assigned</option>
            {props.team.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </label>
      </div>
      {props.pages.length > 0 && (
        <div className="rounded border bg-neutral-50 p-3">
          <label className="block">
            Put on page
            <select className={sel} value={page} onChange={(e) => setPage(e.target.value)}>
              {props.pages.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </label>
          <button
            className="mt-2 w-full rounded bg-[#1b365d] px-3 py-2 font-semibold text-white disabled:opacity-50"
            disabled={pending || !page}
            onClick={() => run(() => placeOnPage(props.id, page))}
          >
            Place on this page
          </button>
          <p className="mt-1 text-xs text-neutral-500">Fills the page&apos;s empty fields with the edited text, name and photos.</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5 disabled:opacity-50"
          disabled={pending}
          onClick={() => run(() => setSubmissionStatus(props.id, "proofreading"))}
        >
          Send to proofreading
        </button>
        {wa && (
          <a className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5 text-emerald-800" href={wa} target="_blank" rel="noreferrer">
            Message on WhatsApp
          </a>
        )}
        <button className="rounded px-3 py-1.5 text-rose-700 underline" onClick={() => setAsideOpen(!aside)}>
          Set aside
        </button>
      </div>
      {aside && (
        <div className="flex gap-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} className="flex-1 rounded border px-2 py-1.5" />
          <button className="rounded bg-rose-700 px-3 py-1.5 font-semibold text-white" disabled={pending} onClick={() => run(() => setAside(props.id, note))}>
            Set aside
          </button>
        </div>
      )}
      {error && <div className="text-rose-700">{error}</div>}
    </div>
  );
}

/** Team entry for submissions that came on paper, by WhatsApp or by email. */
export function PaperEntryForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ busy: boolean; error?: string; done?: string }>({ busy: false });
  const [minor, setMinor] = useState(false);
  const input = "mt-1 block w-full rounded border px-2 py-1.5";
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="rounded bg-surface-high px-3 py-1.5 text-sm font-semibold text-ink hover:bg-surface-highest">
        + Add paper / WhatsApp entry
      </button>
    );
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    setState({ busy: true });
    const res = await fetch("/api/submissions", { method: "POST", body: new FormData(formEl) });
    const body = (await res.json()) as { ok?: boolean; id?: string; number?: string; error?: string };
    if (!res.ok || !body.ok) return setState({ busy: false, error: body.error ?? "Could not save" });
    setState({ busy: false, done: body.number });
    formEl.reset();
    router.push(`/submissions?id=${body.id}`);
    router.refresh();
  }
  return (
    <form onSubmit={submit} className="w-full card p-4 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-primary">Add an entry that came on paper, WhatsApp or email</h2>
        <button type="button" className="text-neutral-500 underline" onClick={() => setOpen(false)}>Close</button>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-4">
        <label>Name<input name="name" required className={input} /></label>
        <label>Flat<input name="unit" className={input} /></label>
        <label>Mobile<input name="phone" inputMode="numeric" className={input} /></label>
        <label>
          Came by
          <select name="source" className={input} defaultValue="paper">
            <option value="paper">Paper</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="email">Email</option>
          </select>
        </label>
        <label>
          Category
          <select name="category" className={input}>
            {Object.entries(CATEGORIES).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Language
          <select name="language" className={input}>
            {Object.entries(LANGUAGES).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <label className="sm:col-span-2">Title<input name="title" required className={input} /></label>
        <label className="sm:col-span-4">
          Text, typed in as written
          <textarea name="body" rows={6} className={input} />
        </label>
        <label className="sm:col-span-2">
          Photos or scans
          <input name="files" type="file" multiple accept="image/jpeg,image/png,image/webp" className="mt-1 block" />
        </label>
        <div className="sm:col-span-2 space-y-1">
          <label className="flex gap-2"><input type="checkbox" name="consent" /> Resident gave permission to print and share</label>
          <label className="flex gap-2"><input type="checkbox" name="isMinor" checked={minor} onChange={(e) => setMinor(e.target.checked)} /> By a child under 18</label>
          {minor && <input name="parentName" required placeholder="Parent's name" className={input} />}
        </div>
      </div>
      {state.error && <div className="mt-2 text-rose-700">{state.error}</div>}
      <button disabled={state.busy} className="mt-3 rounded bg-[#1b365d] px-4 py-2 font-semibold text-white disabled:opacity-50">
        {state.busy ? "Saving…" : "Save entry"}
      </button>
    </form>
  );
}

export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="text-[#006398] underline"
      onClick={async () => {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}
