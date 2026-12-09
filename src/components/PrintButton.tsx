"use client";

export function PrintButton({ label = "Print" }: { label?: string }) {
  return (
    <button className="rounded bg-[#1b365d] px-4 py-2 text-sm font-semibold text-white" onClick={() => window.print()}>
      {label}
    </button>
  );
}
