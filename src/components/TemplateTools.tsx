"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  addPageFromTemplate,
  archiveTemplate,
  createTemplate,
  deleteTemplate,
  duplicateTemplate,
  saveAsTemplate,
} from "@/app/(studio)/template-actions";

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

export function NewTemplateForm({ sections }: { sections: string[] }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [section, setSection] = useState("");
  const [start, setStart] = useState<"starter" | "blank">("starter");
  if (!open)
    return (
      <button className="rounded bg-[#1b365d] px-3 py-1.5 text-sm font-semibold text-white" onClick={() => setOpen(true)}>
        + New template
      </button>
    );
  return (
    <form
      className="w-full card p-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const id = await createTemplate({ name, section, start });
          router.push(`/templates/${id}`);
        });
      }}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-primary">New layout template</h2>
        <button type="button" className="text-neutral-500 underline" onClick={() => setOpen(false)}>Close</button>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label>
          Name
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Resident spotlight" className="mt-1 block w-full rounded border px-2 py-1.5" />
        </label>
        <label>
          Section
          <input list="template-sections" value={section} onChange={(e) => setSection(e.target.value)} placeholder="Our people" className="mt-1 block w-full rounded border px-2 py-1.5" />
          <datalist id="template-sections">
            {sections.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>
        <fieldset>
          <legend>Start from</legend>
          <label className="mt-1 flex gap-2">
            <input type="radio" checked={start === "starter"} onChange={() => setStart("starter")} /> Headline, photo, quote and 2-column text
          </label>
          <label className="flex gap-2">
            <input type="radio" checked={start === "blank"} onChange={() => setStart("blank")} /> A blank page
          </label>
        </fieldset>
      </div>
      {error && <div className="mt-2 text-rose-700">{error}</div>}
      <button disabled={pending} className="mt-3 rounded bg-[#1b365d] px-4 py-2 font-semibold text-white disabled:opacity-50">
        {pending ? "Creating…" : "Create and open the builder"}
      </button>
    </form>
  );
}

/** Actions on a custom template card in the gallery. */
export function TemplateCardActions(props: { id: string; name: string; archived: boolean; issue: { id: string; title: string } | null }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const btn = "rounded border px-2 py-1 hover:bg-neutral-50 disabled:opacity-50";
  return (
    <div className={`space-y-2 text-xs ${pending ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap gap-1.5">
        {!props.archived && props.issue && (
          <button
            className={btn}
            disabled={pending}
            onClick={() =>
              run(async () => {
                const pageId = await addPageFromTemplate(props.id, props.issue!.id);
                setAdded(pageId);
              })
            }
          >
            Add page to {props.issue.title}
          </button>
        )}
        <button className={btn} disabled={pending} onClick={() => run(async () => router.push(`/templates/${await duplicateTemplate(props.id)}`))}>
          Duplicate
        </button>
        <button className={btn} disabled={pending} onClick={() => run(() => archiveTemplate(props.id, !props.archived))}>
          {props.archived ? "Restore" : "Archive"}
        </button>
        {props.archived && (
          <button className={`${btn} text-rose-700`} onClick={() => setConfirm(confirm === null ? "" : null)}>
            Delete
          </button>
        )}
      </div>
      {added && props.issue && (
        <div className="text-emerald-800">
          Page added.{" "}
          <a className="underline" href={`/issues/${props.issue.id}/pages/${added}`}>
            Open it
          </a>
        </div>
      )}
      {confirm !== null && (
        <div className="rounded border border-rose-200 bg-rose-50 p-2">
          <div>Type <strong>{props.name}</strong> to delete it. Pages made from it keep their layout.</div>
          <div className="mt-1 flex gap-1.5">
            <input aria-label="Template name to confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="min-w-0 flex-1 rounded border px-2 py-1" />
            <button className="rounded bg-rose-700 px-2 py-1 font-semibold text-white disabled:opacity-50" disabled={confirm.trim() !== props.name || pending} onClick={() => run(() => deleteTemplate(props.id, confirm))}>
              Delete forever
            </button>
          </div>
        </div>
      )}
      {error && <div className="text-rose-700">{error}</div>}
    </div>
  );
}

/** "Save as template" on the page editor. */
export function SaveAsTemplate({ pageId, defaultName, free }: { pageId: string; defaultName: string; free: boolean }) {
  const { pending, error, run } = useRun();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(defaultName);
  const [done, setDone] = useState<string | null>(null);
  if (done)
    return (
      <span className="text-sm text-emerald-800">
        Saved as a template. <a className="underline" href={`/templates/${done}`}>Open in the builder</a>
      </span>
    );
  if (!open)
    return (
      <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5 text-sm" onClick={() => setOpen(true)}>
        Save as template
      </button>
    );
  return (
    <form
      className="flex flex-wrap items-center gap-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => setDone(await saveAsTemplate(pageId, { name })));
      }}
    >
      <input aria-label="Template name" required value={name} onChange={(e) => setName(e.target.value)} className="w-64 rounded border px-2 py-1.5" />
      <button disabled={pending} className="rounded bg-[#1b365d] px-3 py-1.5 font-semibold text-white disabled:opacity-50">
        Save
      </button>
      <button type="button" className="text-neutral-500 underline" onClick={() => setOpen(false)}>Cancel</button>
      <span className="w-full text-xs text-neutral-500">
        {free ? "Saves this page's free layout, so other pages can use it." : "Saves this template with the fields filled in as they are now."}
      </span>
      {error && <span className="w-full text-rose-700">{error}</span>}
    </form>
  );
}

/** On a built-in template card: start a custom layout drawn over it. */
export function StartFromBuiltIn({ baseKey, name, section }: { baseKey: string; name: string; section: string | null }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  return (
    <div className="text-xs">
      <button
        className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-2 py-1 disabled:opacity-50"
        disabled={pending}
        onClick={() => run(async () => router.push(`/templates/${await createTemplate({ name: `My ${name}`, section: section ?? undefined, start: "over", baseKey })}`))}
      >
        Customise a copy
      </button>
      {error && <div className="mt-1 text-rose-700">{error}</div>}
    </div>
  );
}
