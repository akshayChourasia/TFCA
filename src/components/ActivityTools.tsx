"use client";

import { useState, useTransition } from "react";
import { restoreActivity } from "@/app/(studio)/activity-actions";

export function RestoreButton({ id, label }: { id: string; label: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex flex-col items-end">
      <button
        disabled={pending}
        className="rounded border border-[#1b365d] px-2 py-1 text-[#1b365d] disabled:opacity-50"
        onClick={() =>
          start(async () => {
            setError(null);
            try {
              await restoreActivity(id);
            } catch (e) {
              setError((e as Error).message);
            }
          })
        }
      >
        {pending ? "Restoring…" : label}
      </button>
      {error && <span className="mt-1 max-w-56 text-right text-rose-700" role="alert">{error}</span>}
    </span>
  );
}
