"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import {
  addNote,
  approveForLayout,
  deleteNote,
  saveEdit,
  sendToFlatplan,
  setReviewer,
  setSignoff,
  setTargetPage,
} from "@/app/(studio)/editorial-actions";
import { assignEditor } from "@/app/(studio)/submissions-actions";
import {
  SIGNOFF_ITEMS,
  WORD_BUDGET,
  applyHouseStyle,
  checkText,
  diffWords,
  signoffDone,
  type Flag,
  type Signoff,
  type SignoffKey,
  type StyleRule,
} from "@/lib/editorial";
import { photoQuality, wordCount } from "@/lib/submissions";

export type DeskItem = {
  id: string;
  number: string;
  title: string;
  body: string;
  originalBody: string;
  status: string;
  statusLabel: string;
  consent: boolean;
  signoff: Signoff;
  assigneeId: string | null;
  reviewerId: string | null;
  targetPageId: string | null;
  pageId: string | null;
  approvedBy: string | null;
};
export type DeskPage = { id: string; label: string; templateKey: string };
export type DeskNote = { id: string; author: string; body: string; at: string; mine: boolean };
export type DeskAsset = { id: string; url: string; fileName: string; widthPx: number | null; heightPx: number | null };

const FLAG_STYLE: Record<Flag["kind"], string> = {
  danda: "bg-amber-200",
  spacing: "bg-neutral-300",
  rule: "bg-rose-200",
};

/** Text with house style problems highlighted. */
export function Flagged({ text, rules }: { text: string; rules: StyleRule[] }) {
  const flags = checkText(text, rules);
  const parts: React.ReactNode[] = [];
  let at = 0;
  flags.forEach((f, i) => {
    if (f.start > at) parts.push(text.slice(at, f.start));
    parts.push(
      <mark key={i} title={f.message} className={`rounded-sm ${FLAG_STYLE[f.kind]} text-inherit`}>
        {text.slice(f.start, f.end).replace(/ /g, " ") || " "}
      </mark>,
    );
    at = f.end;
  });
  parts.push(text.slice(at));
  return <>{parts}</>;
}

function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<unknown>, after?: () => void) =>
    start(async () => {
      setError(null);
      try {
        await fn();
        after?.();
      } catch (e) {
        setError((e as Error).message);
      }
    });
  return { pending, error, run };
}

/** The middle column: edited copy with autosave, house style, changes view and word budget. */
export function EditPane(props: { item: DeskItem; rules: StyleRule[]; pages: DeskPage[]; canApprove: boolean; readOnly: boolean }) {
  const { item, rules, pages } = props;
  const [title, setTitle] = useState(item.title);
  const [body, setBody] = useState(item.body);
  const [saved, setSaved] = useState<"saved" | "saving" | "unsaved" | "error">("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showChanges, setShowChanges] = useState(false);
  const [applied, setApplied] = useState<string | null>(null);
  const [target, setTarget] = useState(item.targetPageId ?? item.pageId ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const { pending, error, run } = useRun();

  const save = async (t: string, b: string) => {
    setSaved("saving");
    try {
      await saveEdit(item.id, { title: t, body: b });
      setSaved("saved");
      setSaveError(null);
    } catch (e) {
      setSaved("error");
      setSaveError((e as Error).message);
    }
  };
  const schedule = (t: string, b: string) => {
    setSaved("unsaved");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => save(t, b), 1200);
  };
  const change = (t: string, b: string) => {
    setTitle(t);
    setBody(b);
    schedule(t, b);
  };
  const insert = (s: string) => {
    const el = area.current;
    if (!el) return;
    const a = el.selectionStart;
    const z = el.selectionEnd;
    const next = body.slice(0, a) + s + body.slice(z);
    change(title, next);
    requestAnimationFrame(() => {
      el.focus();
      el.selectionStart = el.selectionEnd = a + s.length;
    });
  };
  const style = () => {
    const r = applyHouseStyle(body, rules);
    const t = applyHouseStyle(title, rules);
    if (r.total + t.total === 0) return setApplied("No house style issues found");
    change(t.text, r.text);
    const c = { danda: r.counts.danda + t.counts.danda, spacing: r.counts.spacing + t.counts.spacing, rule: r.counts.rule + t.counts.rule };
    setApplied(`Fixed ${[c.danda && `${c.danda} danda`, c.spacing && `${c.spacing} spacing`, c.rule && `${c.rule} spelling`].filter(Boolean).join(", ")}`);
  };

  const flagsLeft = useMemo(() => checkText(body, rules).length + checkText(title, rules).length, [body, title, rules]);
  const diff = useMemo(() => (showChanges ? diffWords(item.originalBody, body) : null), [showChanges, item.originalBody, body]);
  const targetPage = pages.find((p) => p.id === target);
  const budget = targetPage ? WORD_BUDGET[targetPage.templateKey] : undefined;
  const words = wordCount(body);
  const fill = budget ? Math.round((words / budget) * 100) : 0;
  const ready = signoffDone(item.signoff) && item.consent;
  const approved = item.status === "approved" || item.status === "placed";

  return (
    <div className="space-y-4">
      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div>
            <h2 className="font-bold text-primary">Edited copy</h2>
            <div className="text-xs text-neutral-500">The version that goes on the page</div>
          </div>
          <span
            className={`rounded px-2 py-0.5 text-xs ${
              saved === "saved" ? "bg-emerald-100 text-emerald-800" : saved === "error" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"
            }`}
            aria-live="polite"
          >
            {saved === "saved" ? "Saved" : saved === "saving" ? "Saving…" : saved === "error" ? "Not saved" : "Unsaved changes"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b bg-neutral-50 px-4 py-2 text-sm">
          <button className="rounded bg-[#1b365d] px-3 py-1 text-white disabled:opacity-50" disabled={props.readOnly} onClick={style}>
            Apply house style
          </button>
          <button
            className={`rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1 ${showChanges ? "border-[#1b365d] bg-sky-50" : "bg-white"}`}
            onClick={() => setShowChanges(!showChanges)}
            aria-pressed={showChanges}
          >
            Show changes
          </button>
          <span className="mx-1 h-5 w-px bg-neutral-300" />
          {["।", "॥", "ॐ", "“”"].map((c) => (
            <button
              key={c}
              className="h-7 min-w-7 rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-1.5 font-semibold disabled:opacity-50"
              title={`Insert ${c}`}
              aria-label={`Insert ${c}`}
              disabled={props.readOnly || showChanges}
              onClick={() => insert(c === "“”" ? "“”" : c)}
            >
              {c}
            </button>
          ))}
          <span className="ml-auto text-xs text-neutral-500">{flagsLeft === 0 ? "✓ House style clean" : `${flagsLeft} style issue${flagsLeft > 1 ? "s" : ""} left`}</span>
        </div>
        {applied && <div className="border-b bg-emerald-50 px-4 py-1.5 text-xs text-emerald-800">{applied}</div>}
        <div className="p-4">
          <input
            value={title}
            onChange={(e) => change(e.target.value, body)}
            disabled={props.readOnly}
            aria-label="Edited title"
            className="w-full rounded border-transparent px-1 font-serif text-2xl font-bold hover:border-neutral-200 focus:border-neutral-300"
          />
          {showChanges ? (
            <div className="mt-3 min-h-80 whitespace-pre-wrap rounded border bg-neutral-50 p-3 font-serif leading-8" aria-label="Changes from the original">
              {diff === null
                ? "This text is too long to compare word by word."
                : diff.map((p, i) =>
                    p.kind === "same" ? (
                      <span key={i}>{p.text}</span>
                    ) : p.kind === "add" ? (
                      <ins key={i} className="bg-emerald-100 text-emerald-900 no-underline">{p.text}</ins>
                    ) : (
                      <del key={i} className="bg-rose-100 text-rose-800">{p.text}</del>
                    ),
                  )}
            </div>
          ) : (
            <textarea
              ref={area}
              value={body}
              onChange={(e) => change(title, e.target.value)}
              disabled={props.readOnly}
              aria-label="Edited text"
              rows={18}
              className="mt-3 w-full rounded border p-3 font-serif leading-8"
            />
          )}
          {saveError && <div className="mt-1 text-sm text-rose-700">{saveError}</div>}
        </div>
      </section>

      <section className="card p-4 text-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="min-w-56 flex-1">
            <span className="font-semibold">Page budget and copyfit</span>
            <select
              className="mt-1 block w-full rounded border px-2 py-1.5"
              value={target}
              disabled={pending}
              onChange={(e) => {
                setTarget(e.target.value);
                run(() => setTargetPage(item.id, e.target.value || null));
              }}
            >
              <option value="">Choose the page it will go on</option>
              {pages.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </label>
          <div className="text-right">
            <div className="text-xl font-semibold">
              {words}
              {budget ? <span className="text-neutral-500"> / {budget}</span> : null}
            </div>
            <div className="text-xs text-neutral-500">{budget ? "words (about one page)" : "words"}</div>
          </div>
        </div>
        {budget ? (
          <>
            <div className="mt-3 h-2 overflow-hidden rounded bg-neutral-100">
              <div className={`h-full ${fill > 100 ? "bg-rose-600" : fill > 90 ? "bg-amber-500" : "bg-[#1b365d]"}`} style={{ width: `${Math.min(fill, 100)}%` }} />
            </div>
            <div className={`mt-1 text-xs ${fill > 100 ? "text-rose-700" : "text-neutral-600"}`}>
              {fill > 100 ? `About ${words - budget} words too long for one page. Trim it or split it over two pages.` : `${fill}% of the page. Fits without overflow.`}
            </div>
          </>
        ) : null}
      </section>

      <section className={`rounded-lg border p-4 text-sm ${approved ? "border-emerald-300 bg-emerald-50" : "bg-white"}`}>
        {approved ? (
          <div className="font-semibold text-emerald-900">✓ Approved for layout{item.approvedBy ? ` by ${item.approvedBy}` : ""}</div>
        ) : (
          <div className="font-semibold">Approval</div>
        )}
        <p className="mt-1 text-neutral-600">
          {approved
            ? "Send it to the page to replace the page's title, byline and text with this version. Photos already on the page stay."
            : ready
              ? props.canApprove
                ? "Every check is ticked. Approve it to send it to the flatplan."
                : "Every check is ticked. A chief editor or proofreader can approve it."
              : "Tick every item in the sign-off checklist first."}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {!approved && props.canApprove && (
            <button
              className="rounded bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
              disabled={!ready || pending || saved !== "saved" || props.readOnly}
              onClick={() => run(() => approveForLayout(item.id))}
            >
              Approve for layout
            </button>
          )}
          {approved && (
            <button
              className="rounded bg-[#1b365d] px-4 py-2 font-semibold text-white disabled:opacity-50"
              disabled={!target || pending || saved !== "saved" || props.readOnly}
              onClick={() => run(() => sendToFlatplan(item.id, target))}
            >
              {item.pageId ? "Update the page" : "Send to flatplan"}
            </button>
          )}
          {approved && !target && <span className="self-center text-xs text-neutral-500">Choose a page above first.</span>}
        </div>
        {error && <div className="mt-2 text-rose-700">{error}</div>}
      </section>
    </div>
  );
}

export function TeamPanel(props: { id: string; assigneeId: string | null; reviewerId: string | null; team: { id: string; name: string; role: string }[]; readOnly: boolean }) {
  const { pending, error, run } = useRun();
  const sel = "mt-1 block w-full rounded border px-2 py-1.5";
  return (
    <section className={`card p-4 text-sm ${pending ? "opacity-60" : ""}`}>
      <h2 className="font-bold text-primary">Editorial team</h2>
      <label className="mt-2 block">
        Editor
        <select className={sel} defaultValue={props.assigneeId ?? ""} disabled={props.readOnly} onChange={(e) => run(() => assignEditor(props.id, e.target.value || null))}>
          <option value="">Not assigned</option>
          {props.team.map((t) => (
            <option key={t.id} value={t.id}>{t.name} · {t.role}</option>
          ))}
        </select>
      </label>
      <label className="mt-2 block">
        Reviewer
        <select className={sel} defaultValue={props.reviewerId ?? ""} disabled={props.readOnly} onChange={(e) => run(() => setReviewer(props.id, e.target.value || null))}>
          <option value="">Not assigned</option>
          {props.team.map((t) => (
            <option key={t.id} value={t.id}>{t.name} · {t.role}</option>
          ))}
        </select>
      </label>
      {error && <div className="mt-2 text-rose-700">{error}</div>}
    </section>
  );
}

export function SignoffPanel(props: { id: string; signoff: Signoff; assets: DeskAsset[]; readOnly: boolean }) {
  const { pending, error, run } = useRun();
  const router = useRouter();
  const lowPhotos = props.assets.filter((a) => photoQuality(a.widthPx).level === "low").length;
  // Ticks show at once; the server's record (who and when) follows.
  const [ticked, setTicked] = useState<Partial<Record<SignoffKey, boolean>>>({});
  const isOn = (k: SignoffKey) => ticked[k] ?? !!props.signoff[k];
  return (
    <section className="card p-4 text-sm" aria-label="Sign-off checklist" aria-busy={pending}>
      <h2 className="font-bold text-primary">Sign-off checklist</h2>
      <ul className="mt-2 space-y-3">
        {(Object.keys(SIGNOFF_ITEMS) as SignoffKey[]).map((k) => {
          const done = isOn(k) ? props.signoff[k] : undefined;
          return (
            <li key={k}>
              <label className="flex gap-2">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={isOn(k)}
                  disabled={props.readOnly}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setTicked((t) => ({ ...t, [k]: on }));
                    run(
                      async () => {
                        try {
                          await setSignoff(props.id, k, on);
                        } catch (err) {
                          setTicked((t) => ({ ...t, [k]: !on }));
                          throw err;
                        }
                      },
                      () => router.refresh(),
                    );
                  }}
                />
                <span>
                  <span className="font-medium">{SIGNOFF_ITEMS[k].label}</span>
                  <span className="block text-xs text-neutral-500">
                    {done
                      ? `✓ ${done.by}, ${new Date(done.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`
                      : isOn(k)
                        ? "Saving…"
                        : SIGNOFF_ITEMS[k].help}
                  </span>
                  {k === "photo" && lowPhotos > 0 && <span className="block text-xs text-rose-700">{lowPhotos} photo{lowPhotos > 1 ? "s are" : " is"} low resolution</span>}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {error && <div className="mt-2 text-rose-700">{error}</div>}
    </section>
  );
}

export function NotesPanel(props: { id: string; notes: DeskNote[]; canModerate: boolean }) {
  const { pending, error, run } = useRun();
  const [text, setText] = useState("");
  return (
    <section className="card p-4 text-sm" aria-label="Editorial notes">
      <h2 className="font-bold text-primary">Editorial notes ({props.notes.length})</h2>
      <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto">
        {props.notes.map((n) => (
          <li key={n.id} className="rounded bg-neutral-50 p-2">
            <div className="flex justify-between text-xs text-neutral-500">
              <span className="font-semibold text-neutral-800">{n.author}</span>
              <span>{n.at}</span>
            </div>
            <div className="mt-1 whitespace-pre-wrap">{n.body}</div>
            {(n.mine || props.canModerate) && (
              <button className="mt-1 text-xs text-neutral-500 underline" disabled={pending} onClick={() => run(() => deleteNote(n.id))}>
                Delete
              </button>
            )}
          </li>
        ))}
        {props.notes.length === 0 && <li className="text-neutral-500">No notes yet.</li>}
      </ul>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) run(() => addNote(props.id, text), () => setText(""));
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a note for the team" className="min-w-0 flex-1 rounded border px-2 py-1.5" />
        <button className="rounded bg-[#1b365d] px-3 py-1.5 font-semibold text-white disabled:opacity-50" disabled={pending || !text.trim()}>
          Add
        </button>
      </form>
      {error && <div className="mt-2 text-rose-700">{error}</div>}
    </section>
  );
}

export function CopyRaw({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="text-xs text-[#006398] underline"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? "Copied" : "Copy original"}
    </button>
  );
}

/** Bulk import of .docx files from the page header. */
export function DocxImport() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<{ busy: boolean; msg?: string; error?: string }>({ busy: false });
  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const fd = new FormData();
    for (const f of Array.from(files)) fd.append("files", f);
    setState({ busy: true });
    const res = await fetch("/api/editorial/import", { method: "POST", body: fd });
    const body = (await res.json()) as { created?: { id: string }[]; failed?: { file: string; error: string }[]; error?: string };
    if (input.current) input.current.value = "";
    if (!res.ok) return setState({ busy: false, error: body.error ?? "Import failed" });
    const n = body.created?.length ?? 0;
    const failed = body.failed ?? [];
    setState({
      busy: false,
      msg: `Imported ${n} file${n === 1 ? "" : "s"}.${failed.length ? ` Could not read: ${failed.map((f) => f.file).join(", ")}.` : ""} Tick consent once you have it.`,
    });
    if (n) router.push(`/editorial?view=desk&id=${body.created![0].id}`);
    router.refresh();
  }
  return (
    <div className="text-sm">
      <input ref={input} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" multiple className="hidden" aria-label="Word files to import" onChange={(e) => upload(e.target.files)} />
      <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5 disabled:opacity-50" disabled={state.busy} onClick={() => input.current?.click()}>
        {state.busy ? "Importing…" : "Bulk import (.docx)"}
      </button>
      {state.msg && <div className="mt-1 max-w-xs text-xs text-emerald-800">{state.msg}</div>}
      {state.error && <div className="mt-1 max-w-xs text-xs text-rose-700">{state.error}</div>}
    </div>
  );
}
