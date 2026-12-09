"use client";

import { useState, useTransition } from "react";
import { respondToProof } from "@/app/proof/actions";

export function ProofForm({ token }: { token: string }) {
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [changes, setChanges] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = (decision: "approved" | "changes") =>
    start(async () => {
      setError(null);
      try {
        await respondToProof(token, { decision, name, comment });
      } catch (e) {
        const msg = (e as Error).message;
        // zod errors arrive as JSON; show the first message.
        try {
          setError((JSON.parse(msg) as { message: string }[])[0]?.message ?? msg);
        } catch {
          setError(msg);
        }
      }
    });
  return (
    <div className="space-y-3 text-sm">
      <label className="block">
        Your name / आपका नाम
        <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 block w-full rounded border px-3 py-2" autoComplete="name" />
      </label>
      {changes && (
        <label className="block">
          What should we change? / क्या बदलना है?
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={4} className="mt-1 block w-full rounded border px-3 py-2" />
        </label>
      )}
      {error && <div className="rounded bg-rose-50 px-3 py-2 text-rose-800" role="alert">{error}</div>}
      <div className="flex flex-wrap gap-2">
        {!changes ? (
          <>
            <button disabled={pending} onClick={() => send("approved")} className="flex-1 rounded bg-emerald-700 px-4 py-2.5 font-semibold text-white disabled:opacity-50">
              Approve for print / स्वीकृत करें
            </button>
            <button disabled={pending} onClick={() => setChanges(true)} className="rounded border px-4 py-2.5 font-medium">
              Request changes
            </button>
          </>
        ) : (
          <>
            <button disabled={pending} onClick={() => send("changes")} className="flex-1 rounded bg-[#1d2b4f] px-4 py-2.5 font-semibold text-white disabled:opacity-50">
              Send changes
            </button>
            <button disabled={pending} onClick={() => setChanges(false)} className="rounded border px-4 py-2.5">Back</button>
          </>
        )}
      </div>
    </div>
  );
}
