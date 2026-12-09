"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  archiveIssue,
  cloneIssue,
  lockIssue,
  purgeIssue,
  restoreIssue,
  setIssueStatus,
  trashIssue,
  unlockIssue,
} from "@/app/(studio)/issue-actions";
import { ISSUE_STATUSES, ISSUE_STATUS_LABELS } from "@/lib/issue-state";
import { deleteIssueTemplate, saveIssueTemplate } from "@/app/(studio)/actions";

type Row = { id: string; title: string; year: number; status: string; archived: boolean; trashed: boolean; locked: boolean };
type Perms = { manage: boolean; admin: boolean };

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

/** Status, clone, archive and trash controls on one row of the issue list. */
export function IssueRowActions({ issue, perms }: { issue: Row; perms: Perms }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [panel, setPanel] = useState<null | "clone" | "template" | "trash" | "purge">(null);
  const [tplName, setTplName] = useState(`${issue.title} ${issue.year} plan`);
  const [saved, setSaved] = useState(false);
  const [year, setYear] = useState(String(issue.year + 1));
  const [confirm, setConfirm] = useState("");
  const link = "underline disabled:opacity-50";

  if (issue.trashed) {
    return (
      <div className="flex flex-col items-end gap-1 text-xs">
        {perms.admin && (
          <div className="flex gap-3">
            <button className={`${link} text-emerald-700`} disabled={pending} onClick={() => run(() => restoreIssue(issue.id))}>
              Restore
            </button>
            <button className={`${link} text-rose-700`} disabled={pending} onClick={() => setPanel(panel === "purge" ? null : "purge")}>
              Delete forever
            </button>
          </div>
        )}
        {panel === "purge" && (
          <ConfirmYear
            year={issue.year}
            value={confirm}
            onChange={setConfirm}
            label="Delete forever"
            pending={pending}
            onConfirm={() => run(() => purgeIssue(issue.id, confirm))}
            note="Pages, bookings and invoices of this issue are removed. This can't be undone."
          />
        )}
        {error && <div className="text-rose-700">{error}</div>}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1 text-xs">
      <div className="flex flex-wrap items-center justify-end gap-3">
        {perms.manage ? (
          <select
            aria-label="Status"
            value={issue.status}
            disabled={pending}
            onChange={(e) => run(() => setIssueStatus(issue.id, e.target.value))}
            className="rounded border px-1.5 py-1"
          >
            {ISSUE_STATUSES.map((s) => (
              <option key={s} value={s}>{ISSUE_STATUS_LABELS[s]}</option>
            ))}
          </select>
        ) : (
          <span>{ISSUE_STATUS_LABELS[issue.status as keyof typeof ISSUE_STATUS_LABELS]}</span>
        )}
        {perms.manage && (
          <button className={`${link} text-[#006398]`} disabled={pending} onClick={() => setPanel(panel === "clone" ? null : "clone")}>
            Copy to new year
          </button>
        )}
        {perms.manage && (
          <button className={`${link} text-[#006398]`} disabled={pending} onClick={() => { setSaved(false); setPanel(panel === "template" ? null : "template"); }}>
            Save as issue template
          </button>
        )}
        {perms.manage && (
          <button className={`${link} text-neutral-700`} disabled={pending} onClick={() => run(() => archiveIssue(issue.id, !issue.archived))}>
            {issue.archived ? "Move to active" : "Archive"}
          </button>
        )}
        {perms.admin && (
          <button className={`${link} text-rose-700`} disabled={pending} onClick={() => setPanel(panel === "trash" ? null : "trash")}>
            Delete
          </button>
        )}
      </div>
      {panel === "clone" && (
        <div className="mt-1 flex items-center gap-2 rounded border bg-neutral-50 p-2">
          <label>
            New year{" "}
            <input value={year} onChange={(e) => setYear(e.target.value)} inputMode="numeric" className="w-20 rounded border px-1.5 py-1" />
          </label>
          <button
            className="rounded bg-[#1b365d] px-2.5 py-1 font-semibold text-white disabled:opacity-50"
            disabled={pending}
            onClick={() =>
              run(async () => {
                const id = await cloneIssue(issue.id, { year: Number(year) });
                router.push(`/issues/${id}`);
              })
            }
          >
            Create copy
          </button>
          <span className="max-w-56 text-neutral-500">Same pages, sections and rate card. Stories and photos start empty.</span>
        </div>
      )}
      {panel === "template" && (
        <div className="mt-1 flex flex-wrap items-center gap-2 rounded border bg-neutral-50 p-2">
          <label>
            Template name{" "}
            <input value={tplName} onChange={(e) => setTplName(e.target.value)} className="w-56 rounded border px-1.5 py-1" />
          </label>
          <button
            className="rounded bg-[#1b365d] px-2.5 py-1 font-semibold text-white disabled:opacity-50"
            disabled={pending || !tplName.trim()}
            onClick={() =>
              run(async () => {
                await saveIssueTemplate(issue.id, tplName);
                setSaved(true);
                router.refresh();
              })
            }
          >
            Save template
          </button>
          <span className="max-w-64 text-neutral-500">
            {saved ? "Saved. Pick it under Start from when you create an issue." : "Keeps page order, designs, sections, headlines and ad layouts. No text or photos."}
          </span>
        </div>
      )}
      {panel === "trash" && (
        <ConfirmYear
          year={issue.year}
          value={confirm}
          onChange={setConfirm}
          label="Move to trash"
          pending={pending}
          onConfirm={() => run(() => trashIssue(issue.id, confirm))}
          note="You can restore it from the trash for 30 days."
        />
      )}
      {error && <div className="text-rose-700">{error}</div>}
    </div>
  );
}

function ConfirmYear(props: {
  year: number;
  value: string;
  onChange: (v: string) => void;
  label: string;
  note: string;
  pending: boolean;
  onConfirm: () => void;
}) {
  return (
    <div className="mt-1 flex flex-wrap items-center justify-end gap-2 rounded border border-rose-200 bg-rose-50 p-2">
      <label>
        Type <strong>{props.year}</strong> to confirm{" "}
        <input value={props.value} onChange={(e) => props.onChange(e.target.value)} className="w-20 rounded border px-1.5 py-1" />
      </label>
      <button
        className="rounded bg-rose-700 px-2.5 py-1 font-semibold text-white disabled:opacity-50"
        disabled={props.pending || props.value.trim() !== String(props.year)}
        onClick={props.onConfirm}
      >
        {props.label}
      </button>
      <span className="text-rose-900">{props.note}</span>
    </div>
  );
}

type PreflightItem = { level: "error" | "warning"; page: number | null; message: string };

/** Lock after printing: keeps the print PDF and freezes every page. */
export function LockPanel(props: { issueId: string; locked: boolean; lockedLabel: string | null; hasPrinted: boolean; canLock: boolean; canOverride: boolean }) {
  const { pending, error, run } = useRun();
  const [blocked, setBlocked] = useState<PreflightItem[] | null>(null);

  const lock = (force: boolean) =>
    run(async () => {
      setBlocked(null);
      const r = await lockIssue(props.issueId, force);
      if (!r.ok) setBlocked(r.preflight);
    });

  return (
    <div className="card p-5 text-sm">
      <h2 className="font-bold text-primary">Lock after printing</h2>
      {props.locked ? (
        <>
          <p className="mt-1 text-neutral-600">
            Locked {props.lockedLabel}. Every page is frozen, so the printed edition can&apos;t change by accident.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            {props.hasPrinted && (
              <a className="rounded bg-[#1b365d] px-3 py-1.5 font-semibold text-white" href={`/api/issues/${props.issueId}/printed`}>
                Download the PDF as printed
              </a>
            )}
            {props.canLock && (
              <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5 disabled:opacity-50" disabled={pending} onClick={() => run(() => unlockIssue(props.issueId))}>
                Unlock for changes
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 text-neutral-600">
            When the issue goes to the printer, lock it. The print PDF is made one last time and kept, and pages can&apos;t be edited until
            someone unlocks it.
          </p>
          {props.canLock ? (
            <button
              className="mt-3 rounded bg-primary-container px-3 py-1.5 font-semibold text-white disabled:opacity-50"
              disabled={pending}
              onClick={() => lock(false)}
            >
              {pending ? "Making the print PDF…" : "Lock and keep print PDF"}
            </button>
          ) : (
            <p className="mt-2 text-neutral-500">Only the chief editor or an admin can lock an issue.</p>
          )}
        </>
      )}
      {blocked && (
        <div className="mt-3 rounded border border-rose-200 bg-rose-50 p-3">
          <div className="font-semibold text-rose-900">Preflight found problems, so the issue wasn&apos;t locked.</div>
          <ul className="mt-1 list-disc pl-5 text-rose-900">
            {blocked
              .filter((b) => b.level === "error")
              .slice(0, 8)
              .map((b, i) => (
                <li key={i}>{b.page ? `Page ${b.page}: ` : ""}{b.message}</li>
              ))}
          </ul>
          {props.canOverride && (
            <button className="mt-2 rounded border border-rose-700 px-3 py-1 text-rose-800 disabled:opacity-50" disabled={pending} onClick={() => lock(true)}>
              Lock anyway
            </button>
          )}
        </div>
      )}
      {error && <div className="mt-2 text-rose-700">{error}</div>}
    </div>
  );
}

/** Remove a saved issue template (built-in ones can't be removed). */
export function DeleteIssueTemplate({ id, name }: { id: string; name: string }) {
  const { pending, error, run } = useRun();
  const [sure, setSure] = useState(false);
  return sure ? (
    <span className="flex items-center gap-2 text-xs">
      <button className="rounded bg-rose-700 px-2 py-1 font-semibold text-white disabled:opacity-50" disabled={pending} onClick={() => run(() => deleteIssueTemplate(id))}>
        Remove {name}
      </button>
      <button className="underline" onClick={() => setSure(false)}>Keep</button>
      {error && <span className="text-rose-700">{error}</span>}
    </span>
  ) : (
    <button className="text-xs text-rose-700 underline" onClick={() => setSure(true)}>
      Remove
    </button>
  );
}
