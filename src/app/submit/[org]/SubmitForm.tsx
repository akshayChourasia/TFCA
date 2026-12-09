"use client";

import { useState } from "react";
import { CATEGORIES, LANGUAGES } from "@/lib/submissions";

export function SubmitForm({ slug }: { slug: string }) {
  const [state, setState] = useState<{ busy: boolean; error?: string; done?: string }>({ busy: false });
  const [minor, setMinor] = useState(false);
  const input = "mt-1 block w-full rounded border px-3 py-2";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState({ busy: true });
    try {
      const res = await fetch(`/api/public/submit/${slug}`, { method: "POST", body: new FormData(e.currentTarget) });
      const body = (await res.json()) as { ok?: boolean; number?: string; error?: string };
      if (!res.ok || !body.ok) throw new Error(body.error ?? "Something went wrong. Please try again.");
      setState({ busy: false, done: body.number });
    } catch (err) {
      setState({ busy: false, error: (err as Error).message });
    }
  }

  if (state.done) {
    return (
      <div className="mt-6 rounded bg-emerald-50 p-4 text-emerald-900">
        <div className="text-lg font-semibold">धन्यवाद! Thank you.</div>
        <p className="mt-1">
          Your entry number is <strong>{state.done}</strong>. The editorial team will review it and contact you on WhatsApp if it is
          selected.
        </p>
        <button className="mt-3 underline" onClick={() => setState({ busy: false })}>Send another</button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-4 text-sm">
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          Your name / आपका नाम
          <input name="name" required className={input} />
        </label>
        <label>
          Flat or villa / फ्लैट नंबर
          <input name="unit" required placeholder="B-402" className={input} />
        </label>
        <label>
          Mobile (WhatsApp)
          <input name="phone" required inputMode="numeric" className={input} />
        </label>
        <label>
          Email (optional)
          <input name="email" type="email" className={input} />
        </label>
        <label>
          What are you sending?
          <select name="category" className={input} defaultValue="memory">
            {Object.entries(CATEGORIES).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Language / भाषा
          <select name="language" className={input} defaultValue="hi">
            {Object.entries(LANGUAGES).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="block">
        Title / शीर्षक
        <input name="title" required className={input} />
      </label>
      <label className="block">
        Your text / आपकी रचना
        <textarea name="body" rows={10} className={input} placeholder="Type or paste your story, poem or article here." />
      </label>
      <label className="block">
        Photos or drawing (up to 5, JPG/PNG, best quality you have)
        <input name="files" type="file" accept="image/jpeg,image/png,image/webp" multiple className="mt-1 block w-full" />
        <span className="text-xs text-neutral-500">Send the original photo, not a WhatsApp-compressed copy, so it prints sharply.</span>
      </label>
      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      <label className="flex items-start gap-2">
        <input type="checkbox" name="isMinor" checked={minor} onChange={(e) => setMinor(e.target.checked)} className="mt-1" />
        <span>This is by a child under 18</span>
      </label>
      {minor && (
        <label className="block">
          Parent&apos;s name (a parent gives the permission below)
          <input name="parentName" required className={input} />
        </label>
      )}
      <label className="flex items-start gap-2 rounded bg-neutral-50 p-3">
        <input type="checkbox" name="consent" required className="mt-1" />
        <span>
          I give permission to print this in the township magazine and share the digital edition, with my name and flat number. The
          editorial team may edit it for length and language.
        </span>
      </label>
      {state.error && <div className="rounded bg-rose-50 px-3 py-2 text-rose-800">{state.error}</div>}
      <button disabled={state.busy} className="w-full rounded bg-[#8b1e2d] px-4 py-2.5 font-semibold text-white disabled:opacity-50">
        {state.busy ? "Sending…" : "Send / भेजें"}
      </button>
    </form>
  );
}
