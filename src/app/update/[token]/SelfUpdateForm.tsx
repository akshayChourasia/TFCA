"use client";

import { useState, useTransition } from "react";
import { updateSelf, type SelfUpdateInput } from "@/app/update/actions";

const FIELDS: { key: Exclude<keyof SelfUpdateInput, "showInDirectory">; label: string; type?: string; hint?: string }[] = [
  { key: "name", label: "Name in English / अंग्रेज़ी में नाम" },
  { key: "nameHi", label: "Name in Hindi / हिंदी में नाम", hint: "As it should print, e.g. राजेश शर्मा" },
  { key: "household", label: "Family members / परिवार के सदस्य", hint: "e.g. Sarita, Rohit, Ananya" },
  { key: "phone", label: "Mobile / मोबाइल", type: "tel" },
  { key: "email", label: "Email (optional)", type: "email" },
  { key: "emergencyName", label: "Emergency contact name (not printed)" },
  { key: "emergencyPhone", label: "Emergency contact mobile (not printed)", type: "tel" },
];

export function SelfUpdateForm({ token, initial }: { token: string; initial: Required<{ [K in keyof SelfUpdateInput]: SelfUpdateInput[K] }> }) {
  const [v, setV] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          setSaved(false);
          try {
            await updateSelf(token, v);
            setSaved(true);
          } catch (err) {
            const msg = (err as Error).message;
            try {
              setError((JSON.parse(msg) as { message: string }[])[0]?.message ?? msg);
            } catch {
              setError(msg);
            }
          }
        });
      }}
    >
      {FIELDS.map((f) => (
        <label key={f.key} className="block">
          {f.label}
          <input
            type={f.type ?? "text"}
            value={String(v[f.key] ?? "")}
            onChange={(e) => setV({ ...v, [f.key]: e.target.value })}
            className="mt-1 block w-full rounded border px-3 py-2"
            lang={f.key === "nameHi" ? "hi" : undefined}
          />
          {f.hint && <span className="text-xs text-neutral-500">{f.hint}</span>}
        </label>
      ))}
      <fieldset className="rounded border p-3">
        <legend className="px-1 font-medium">Print me in the directory? / डायरेक्टरी में नाम छापें?</legend>
        <label className="flex items-center gap-2 py-1">
          <input type="radio" name="consent" checked={v.showInDirectory} onChange={() => setV({ ...v, showInDirectory: true })} />
          Yes, print my name, flat and mobile / हाँ
        </label>
        <label className="flex items-center gap-2 py-1">
          <input type="radio" name="consent" checked={!v.showInDirectory} onChange={() => setV({ ...v, showInDirectory: false })} />
          No, keep me out of print / नहीं
        </label>
      </fieldset>
      {error && <div className="rounded bg-rose-50 px-3 py-2 text-rose-800" role="alert">{error}</div>}
      {saved && <div className="rounded bg-emerald-50 px-3 py-2 text-emerald-900" role="status">Saved. Thank you! / धन्यवाद!</div>}
      <button disabled={pending} className="w-full rounded bg-[#1b365d] px-4 py-2.5 font-semibold text-white disabled:opacity-50">
        {pending ? "Saving…" : "Save my details / सेव करें"}
      </button>
    </form>
  );
}
