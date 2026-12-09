"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  createAllUpdateLinks,
  createUpdateLink,
  deleteMember,
  generateDirectoryPages,
  importMembers,
  saveMember,
  setConsent,
  type MemberInput,
} from "@/app/(studio)/members-actions";
import { rowsFromCsv, type ImportRow } from "@/lib/members";

/** Server action errors from zod arrive as a JSON list; show the first message. */
export function errorText(e: unknown) {
  const msg = (e as Error).message;
  try {
    const list = JSON.parse(msg) as { message: string }[];
    return list[0]?.message ?? msg;
  } catch {
    return msg;
  }
}

function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError(errorText(e));
      }
    });
  return { pending, error, run };
}

const waLink = (phone: string | null, text: string) =>
  `https://wa.me/${phone ? `91${phone.replace(/\D/g, "").slice(-10)}` : ""}?text=${encodeURIComponent(text)}`;

export type MemberRowData = {
  id: string;
  name: string;
  nameHi: string | null;
  unit: string | null;
  sector: string | null;
  phone: string | null;
  household: string | null;
  email: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  profession: string | null;
  notes: string | null;
  showInDirectory: boolean;
  consentLabel: string | null;
  selfUpdated: string | null;
  linkToken: string | null;
};

const FIELDS: { key: keyof MemberInput; label: string; wide?: boolean; type?: string }[] = [
  { key: "name", label: "Name (English)" },
  { key: "nameHi", label: "नाम (हिंदी)" },
  { key: "unit", label: "Flat / unit" },
  { key: "sector", label: "Sector / block" },
  { key: "phone", label: "Mobile", type: "tel" },
  { key: "email", label: "Email", type: "email" },
  { key: "household", label: "Family members", wide: true },
  { key: "profession", label: "Profession" },
  { key: "emergencyName", label: "Emergency contact (not printed)" },
  { key: "emergencyPhone", label: "Emergency phone (not printed)", type: "tel" },
  { key: "notes", label: "Team notes", wide: true },
];

function MemberForm({ initial, onSaved, onCancel, id }: { initial?: MemberRowData; onSaved: () => void; onCancel?: () => void; id: string | null }) {
  const { pending, error, run } = useRun();
  const [v, setV] = useState<MemberInput>(() => ({
    name: initial?.name ?? "",
    nameHi: initial?.nameHi ?? "",
    unit: initial?.unit ?? "",
    sector: initial?.sector ?? "",
    phone: initial?.phone ?? "",
    email: initial?.email ?? "",
    household: initial?.household ?? "",
    profession: initial?.profession ?? "",
    emergencyName: initial?.emergencyName ?? "",
    emergencyPhone: initial?.emergencyPhone ?? "",
    notes: initial?.notes ?? "",
    showInDirectory: initial?.showInDirectory ?? true,
  }));
  return (
    <form
      className="space-y-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await saveMember(id, v);
          onSaved();
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {FIELDS.map((f) => (
          <label key={f.key} className={`block ${f.wide ? "sm:col-span-2" : ""}`}>
            {f.label}
            <input
              type={f.type ?? "text"}
              value={String(v[f.key] ?? "")}
              onChange={(e) => setV({ ...v, [f.key]: e.target.value })}
              className="mt-1 block w-full rounded border px-2 py-1.5"
              lang={f.key === "nameHi" ? "hi" : undefined}
            />
          </label>
        ))}
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={v.showInDirectory} onChange={(e) => setV({ ...v, showInDirectory: e.target.checked })} />
        Agreed to appear in the printed directory
      </label>
      {error && <div className="rounded bg-rose-50 px-3 py-2 text-rose-800" role="alert">{error}</div>}
      <div className="flex gap-2">
        <button disabled={pending} className="rounded bg-[#1b365d] px-4 py-2 font-semibold text-white disabled:opacity-50">
          {pending ? "Saving…" : id ? "Save member" : "Add member"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-4 py-2">Cancel</button>
        )}
      </div>
    </form>
  );
}

export function AddMemberButton() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="rounded bg-[#1b365d] px-3 py-2 text-sm font-semibold text-white">
        + Add member
      </button>
    );
  return (
    <div className="card p-4">
      <h2 className="mb-3 font-bold text-primary">New member</h2>
      <MemberForm id={null} onSaved={() => (setOpen(false), router.refresh())} onCancel={() => setOpen(false)} />
    </div>
  );
}

/** One resident in the members table. */
export function MemberRow({ m, origin, orgName }: { m: MemberRowData; origin: string; orgName: string }) {
  const { pending, error, run } = useRun();
  const [consent, setLocalConsent] = useState(m.showInDirectory);
  const [editing, setEditing] = useState(false);
  const [token, setToken] = useState(m.linkToken);
  const [copied, setCopied] = useState(false);
  const router = useRouter();
  const url = token ? `${origin}/update/${token}` : null;
  const msg = url
    ? `Namaste ${m.name}, please check your details for the ${orgName} magazine directory and tell us if you'd like to be listed: ${url}`
    : "";
  return (
    <>
      <tr className={`border-t align-top ${pending ? "opacity-60" : ""}`} aria-label={m.name}>
        <td className="px-3 py-2 whitespace-nowrap">
          {m.unit ?? "—"}
          {m.sector && <div className="text-xs text-neutral-500">{m.sector}</div>}
        </td>
        <td className="px-3 py-2">
          <div className="font-medium">{m.name}</div>
          {m.nameHi && <div className="text-neutral-600" lang="hi">{m.nameHi}</div>}
          {m.selfUpdated && <div className="text-xs text-emerald-700">Updated by resident {m.selfUpdated}</div>}
        </td>
        <td className="px-3 py-2 text-neutral-700">{m.household ?? ""}</td>
        <td className="px-3 py-2 whitespace-nowrap">{m.phone ?? <span className="text-amber-700">No mobile</span>}</td>
        <td className="px-3 py-2">
          <label className="flex items-center gap-2 whitespace-nowrap">
            <input
              type="checkbox"
              aria-label={`Print ${m.name} in directory`}
              checked={consent}
              disabled={pending}
              onChange={(e) => {
                const on = e.target.checked;
                setLocalConsent(on);
                run(async () => {
                  try {
                    await setConsent(m.id, on);
                  } catch (err) {
                    setLocalConsent(!on);
                    throw err;
                  }
                });
              }}
            />
            {consent ? "Print" : "Don't print"}
          </label>
          {m.consentLabel && <div className="text-xs text-neutral-500">{m.consentLabel}</div>}
        </td>
        <td className="px-3 py-2 text-xs">
          <div className="flex flex-wrap gap-2">
            <button className="text-[#006398] underline" onClick={() => setEditing(!editing)}>{editing ? "Close" : "Edit"}</button>
            {url ? (
              <>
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
                <a className="text-emerald-700 underline" target="_blank" rel="noreferrer" href={waLink(m.phone, msg)}>WhatsApp</a>
              </>
            ) : (
              <button className="text-[#006398] underline" onClick={() => run(async () => setToken(await createUpdateLink(m.id)))}>
                Self-update link
              </button>
            )}
          </div>
          {error && <div className="mt-1 text-rose-700" role="alert">{error}</div>}
        </td>
      </tr>
      {editing && (
        <tr className="bg-neutral-50">
          <td colSpan={6} className="px-3 py-4">
            <MemberForm id={m.id} initial={m} onSaved={() => (setEditing(false), router.refresh())} onCancel={() => setEditing(false)} />
            <button
              className="mt-3 text-xs text-rose-700 underline"
              onClick={() => {
                if (confirm(`Remove ${m.name} from the members list?`)) run(() => deleteMember(m.id));
              }}
            >
              Remove member
            </button>
          </td>
        </tr>
      )}
    </>
  );
}

/** CSV import with a preview before anything is saved. */
export function ImportMembers() {
  const { pending, error, run } = useRun();
  const [preview, setPreview] = useState<{ rows: ImportRow[]; problems: string[]; columns: string[] } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  return (
    <div className="space-y-3 text-sm">
      <p className="text-neutral-600">
        Upload a CSV with a header row. Columns we read: name, name_hi, flat, sector, mobile, family, email, consent (yes/no). Hindi headers such as नाम and मोबाइल work too.
        Existing members (same flat and name) are updated; empty cells never wipe what you have.
      </p>
      <input
        type="file"
        accept=".csv,text/csv"
        aria-label="CSV file"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          setDone(null);
          setPreview(f ? rowsFromCsv(await f.text()) : null);
        }}
      />
      {preview && (
        <div className="space-y-2">
          <div>
            <strong>{preview.rows.length}</strong> members found. Columns: {preview.columns.join(", ") || "none"}.
            {!preview.columns.includes("consent") && " No consent column, so new members won't print until consent is recorded."}
          </div>
          {preview.problems.length > 0 && (
            <ul className="list-disc rounded bg-amber-50 py-2 pl-8 text-amber-900">
              {preview.problems.slice(0, 8).map((p) => (
                <li key={p}>{p}</li>
              ))}
              {preview.problems.length > 8 && <li>…and {preview.problems.length - 8} more</li>}
            </ul>
          )}
          {preview.rows.length > 0 && (
            <table className="w-full text-xs">
              <thead className="text-left text-neutral-500">
                <tr>
                  <th className="py-1">Name</th>
                  <th>Hindi</th>
                  <th>Flat</th>
                  <th>Mobile</th>
                  <th>Consent</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.slice(0, 5).map((r, i) => (
                  <tr key={i} className="border-t">
                    <td className="py-1">{r.name}</td>
                    <td>{r.nameHi}</td>
                    <td>{r.unit}</td>
                    <td>{r.phone}</td>
                    <td>{r.consent === undefined ? "—" : r.consent ? "Yes" : "No"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <button
            disabled={pending || !preview.rows.length}
            className="rounded bg-[#1b365d] px-4 py-2 font-semibold text-white disabled:opacity-50"
            onClick={() =>
              run(async () => {
                const r = await importMembers(preview.rows);
                setDone(`Imported: ${r.added} added, ${r.updated} updated.`);
                setPreview(null);
              })
            }
          >
            {pending ? "Importing…" : `Import ${preview.rows.length} members`}
          </button>
        </div>
      )}
      {done && <div className="rounded bg-emerald-50 px-3 py-2 text-emerald-900" role="status">{done}</div>}
      {error && <div className="rounded bg-rose-50 px-3 py-2 text-rose-800" role="alert">{error}</div>}
    </div>
  );
}

export function GenerateDirectoryButton({ issueId, disabled }: { issueId: string; disabled?: string | null }) {
  const { pending, error, run } = useRun();
  const [done, setDone] = useState<string | null>(null);
  return (
    <div className="space-y-2 text-sm">
      <button
        disabled={pending || !!disabled}
        title={disabled ?? undefined}
        className="rounded bg-[#1b365d] px-3 py-2 font-semibold text-white disabled:opacity-50"
        onClick={() =>
          run(async () => {
            const r = await generateDirectoryPages(issueId);
            setDone(`Directory now ${r.pages} page${r.pages === 1 ? "" : "s"}${r.added ? `, ${r.added} added` : ""}${r.removed ? `, ${r.removed} removed` : ""}.`);
          })
        }
      >
        {pending ? "Updating…" : "Generate directory pages"}
      </button>
      {disabled && <div className="text-xs text-neutral-500">{disabled}</div>}
      {done && <div className="text-emerald-800" role="status">{done}</div>}
      {error && <div className="text-rose-700" role="alert">{error}</div>}
    </div>
  );
}

export function AllLinksButton({ missing }: { missing: number }) {
  const { pending, error, run } = useRun();
  const [done, setDone] = useState<string | null>(null);
  return (
    <div className="text-sm">
      <button
        disabled={pending || missing === 0}
        className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-2 disabled:opacity-50"
        onClick={() => run(async () => setDone(`${await createAllUpdateLinks()} links created. Send them from each row.`))}
      >
        {pending ? "Creating…" : missing ? `Create self-update links for ${missing} residents` : "Everyone with a mobile has a link"}
      </button>
      {done && <div className="mt-1 text-emerald-800" role="status">{done}</div>}
      {error && <div className="mt-1 text-rose-700" role="alert">{error}</div>}
    </div>
  );
}
