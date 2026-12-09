"use client";

import { useState, useTransition } from "react";
import {
  addLine,
  addUsualLines,
  createPrintOrder,
  deleteLine,
  deletePrintOrder,
  setLinePaid,
  setPrintPaid,
  setPrintStep,
  updateLine,
  updatePrintOrder,
} from "@/app/(studio)/budget-actions";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, PRINT_STEPS, nextStep, stepIndex, stepLabel } from "@/lib/budget";
import { PAYMENT_METHODS, inr } from "@/lib/money";
import type { PrintSpecs } from "@/db/schema";

function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      setError(null);
      try {
        await fn();
      } catch (e) {
        const m = (e as Error).message;
        try {
          setError((JSON.parse(m) as { message: string }[])[0]?.message ?? m);
        } catch {
          setError(m);
        }
      }
    });
  return { pending, error, run };
}

const todayIST = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const num = (s: string) => (s.trim() === "" ? null : Math.max(0, Math.round(Number(s.replace(/[,₹\s]/g, "")) || 0)));

export type LineRow = {
  id: string;
  kind: "expense" | "income";
  category: string;
  description: string;
  vendor: string | null;
  plannedInr: number;
  actualInr: number | null;
  paidOn: string | null;
  paymentMethod: string | null;
  paymentRef: string | null;
};

/** An editable budget row. Fields save when you leave them. */
export function BudgetLineRow({ line }: { line: LineRow }) {
  const { pending, error, run } = useRun();
  const [paying, setPaying] = useState(false);
  const [date, setDate] = useState(todayIST());
  const [method, setMethod] = useState<string>("UPI");
  const [ref, setRef] = useState("");
  const cats = line.kind === "expense" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  const cell = "w-full rounded border border-transparent px-1.5 py-1 hover:border-neutral-200 focus:border-neutral-300";
  const save = (patch: Parameters<typeof updateLine>[1]) => run(() => updateLine(line.id, patch));
  const paidWord = line.kind === "expense" ? "Paid" : "Received";
  return (
    <>
      <tr className={`align-top ${pending ? "opacity-60" : ""}`}>
        <td className="px-2 py-1">
          <select aria-label="Category" defaultValue={line.category} className={cell} onChange={(e) => save({ category: e.target.value })}>
            {[...new Set([line.category, ...cats])].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </td>
        <td className="px-2 py-1">
          <input aria-label="Description" defaultValue={line.description} placeholder="What for" className={cell} onBlur={(e) => e.target.value !== line.description && save({ description: e.target.value })} />
        </td>
        <td className="px-2 py-1">
          <input aria-label={line.kind === "expense" ? "Vendor" : "From"} defaultValue={line.vendor ?? ""} placeholder="—" className={cell} onBlur={(e) => e.target.value !== (line.vendor ?? "") && save({ vendor: e.target.value || null })} />
        </td>
        <td className="px-2 py-1">
          <input
            aria-label="Planned"
            inputMode="numeric"
            defaultValue={line.plannedInr || ""}
            placeholder="0"
            className={`${cell} text-right`}
            onBlur={(e) => {
              const v = num(e.target.value) ?? 0;
              if (v !== line.plannedInr) save({ plannedInr: v });
            }}
          />
        </td>
        <td className="px-2 py-1">
          <input
            aria-label="Actual"
            inputMode="numeric"
            defaultValue={line.actualInr ?? ""}
            placeholder="—"
            className={`${cell} text-right`}
            onBlur={(e) => {
              const v = num(e.target.value);
              if (v !== line.actualInr) save({ actualInr: v });
            }}
          />
        </td>
        <td className="px-2 py-1 text-xs">
          {line.paidOn ? (
            <div className="text-emerald-800">
              ✓ {paidWord} {new Date(`${line.paidOn}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
              {line.paymentMethod ? ` · ${line.paymentMethod}` : ""}
              {line.paymentRef ? ` · ${line.paymentRef}` : ""}
              <button className="ml-1 text-neutral-500 underline" onClick={() => run(() => setLinePaid(line.id, null))}>Undo</button>
            </div>
          ) : (
            <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-2 py-1" onClick={() => setPaying(!paying)}>
              Mark {paidWord.toLowerCase()}
            </button>
          )}
        </td>
        <td className="px-2 py-1 text-right">
          <button aria-label="Delete line" className="text-xs text-rose-700 underline" onClick={() => run(() => deleteLine(line.id))}>
            Delete
          </button>
        </td>
      </tr>
      {(paying || error) && (
        <tr>
          <td colSpan={7} className="px-2 pb-2">
            {paying && (
              <form
                className="flex flex-wrap items-end gap-2 rounded bg-neutral-50 p-2 text-xs"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(async () => {
                    await setLinePaid(line.id, { date, method, ref });
                    setPaying(false);
                  });
                }}
              >
                <label>
                  Date
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-0.5 block rounded border px-1.5 py-1" />
                </label>
                <label>
                  By
                  <select value={method} onChange={(e) => setMethod(e.target.value)} className="mt-0.5 block rounded border px-1.5 py-1">
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Reference
                  <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="UPI ref, cheque no." className="mt-0.5 block rounded border px-1.5 py-1" />
                </label>
                <button className="rounded bg-[#1b365d] px-2 py-1 font-semibold text-white">Save</button>
                <button type="button" className="underline" onClick={() => setPaying(false)}>Cancel</button>
              </form>
            )}
            {error && <div className="text-xs text-rose-700">{error}</div>}
          </td>
        </tr>
      )}
    </>
  );
}

export function AddLineButtons({ issueId, kind, usual }: { issueId: string; kind: "expense" | "income"; usual?: boolean }) {
  const { pending, error, run } = useRun();
  const [added, setAdded] = useState<number | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5 disabled:opacity-50" disabled={pending} onClick={() => run(() => addLine(issueId, kind))}>
        + Add {kind === "expense" ? "cost" : "income"} line
      </button>
      {usual && (
        <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5 disabled:opacity-50" disabled={pending} onClick={() => run(async () => setAdded(await addUsualLines(issueId)))}>
          Add the usual lines
        </button>
      )}
      {added !== null && <span className="text-xs text-neutral-600">{added ? `Added ${added}` : "They are all there already"}</span>}
      {error && <span className="text-xs text-rose-700">{error}</span>}
    </div>
  );
}

export type OrderRow = {
  id: string;
  printer: string;
  contactName: string | null;
  phone: string | null;
  copies: number;
  specs: PrintSpecs;
  quoteInr: number | null;
  finalInr: number | null;
  status: string;
  steps: Record<string, string>;
  dueOn: string | null;
  deliveredCopies: number | null;
  paidOn: string | null;
  notes: string | null;
};

const SPEC_FIELDS: { key: keyof PrintSpecs; label: string; placeholder: string }[] = [
  { key: "size", label: "Size", placeholder: "A4, 210 × 297 mm" },
  { key: "coverPaper", label: "Cover paper", placeholder: "300 gsm art card" },
  { key: "innerPaper", label: "Inner paper", placeholder: "130 gsm matt art" },
  { key: "colour", label: "Colour", placeholder: "4/4 CMYK" },
  { key: "finish", label: "Cover finish", placeholder: "Matt lamination" },
  { key: "binding", label: "Binding", placeholder: "Saddle stitch" },
];

function OrderForm({ initial, onSave, onCancel, pending }: { initial: Partial<OrderRow>; onSave: (v: Parameters<typeof createPrintOrder>[1]) => void; onCancel?: () => void; pending: boolean }) {
  const [f, setF] = useState({
    printer: initial.printer ?? "",
    contactName: initial.contactName ?? "",
    phone: initial.phone ?? "",
    copies: initial.copies?.toString() ?? "",
    quote: initial.quoteInr?.toString() ?? "",
    final: initial.finalInr?.toString() ?? "",
    dueOn: initial.dueOn ?? "",
    delivered: initial.deliveredCopies?.toString() ?? "",
    notes: initial.notes ?? "",
    specs: { size: "A4, 210 × 297 mm", binding: "Saddle stitch", colour: "4/4 CMYK", ...initial.specs } as PrintSpecs,
  });
  const set = (k: keyof typeof f, v: string) => setF({ ...f, [k]: v });
  const input = "mt-0.5 block w-full rounded border px-2 py-1.5";
  return (
    <form
      className="grid gap-3 text-sm sm:grid-cols-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          printer: f.printer,
          contactName: f.contactName,
          phone: f.phone,
          copies: num(f.copies) ?? 0,
          specs: f.specs,
          quoteInr: num(f.quote),
          finalInr: num(f.final),
          dueOn: f.dueOn || null,
          deliveredCopies: num(f.delivered),
          notes: f.notes,
        });
      }}
    >
      <label className="sm:col-span-2">Printing press<input required value={f.printer} onChange={(e) => set("printer", e.target.value)} className={input} /></label>
      <label>Contact<input value={f.contactName} onChange={(e) => set("contactName", e.target.value)} className={input} /></label>
      <label>Mobile<input value={f.phone} inputMode="numeric" onChange={(e) => set("phone", e.target.value)} className={input} /></label>
      <label>Copies<input value={f.copies} inputMode="numeric" onChange={(e) => set("copies", e.target.value)} className={input} /></label>
      <label>Quote (₹)<input value={f.quote} inputMode="numeric" onChange={(e) => set("quote", e.target.value)} className={input} /></label>
      <label>Final bill (₹)<input value={f.final} inputMode="numeric" onChange={(e) => set("final", e.target.value)} className={input} /></label>
      <label>Delivery by<input type="date" value={f.dueOn} onChange={(e) => set("dueOn", e.target.value)} className={input} /></label>
      {SPEC_FIELDS.map((s) => (
        <label key={s.key}>
          {s.label}
          <input value={f.specs[s.key] ?? ""} placeholder={s.placeholder} onChange={(e) => setF({ ...f, specs: { ...f.specs, [s.key]: e.target.value } })} className={input} />
        </label>
      ))}
      <label>Copies delivered<input value={f.delivered} inputMode="numeric" onChange={(e) => set("delivered", e.target.value)} className={input} /></label>
      <label className="sm:col-span-3">Notes<input value={f.notes} onChange={(e) => set("notes", e.target.value)} className={input} /></label>
      <div className="flex items-center gap-2 sm:col-span-4">
        <button disabled={pending} className="rounded bg-[#1b365d] px-4 py-2 font-semibold text-white disabled:opacity-50">Save print order</button>
        {onCancel && <button type="button" className="text-neutral-500 underline" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

export function NewPrintOrder({ issueId, copiesHint }: { issueId: string; copiesHint: number | null }) {
  const { pending, error, run } = useRun();
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button className="rounded bg-[#1b365d] px-3 py-1.5 text-sm font-semibold text-white" onClick={() => setOpen(true)}>
        + New print order
      </button>
    );
  return (
    <div className="card p-4">
      <h3 className="mb-3 font-semibold">New print order</h3>
      <OrderForm initial={{ copies: copiesHint ?? undefined }} pending={pending} onCancel={() => setOpen(false)} onSave={(v) => run(async () => { await createPrintOrder(issueId, v); setOpen(false); })} />
      {error && <div className="mt-2 text-sm text-rose-700">{error}</div>}
    </div>
  );
}

/** A print order with its steps to delivery. */
export function PrintOrderCard({ order, exportHref }: { order: OrderRow; exportHref: string }) {
  const { pending, error, run } = useRun();
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(todayIST());
  const cancelled = order.status === "cancelled";
  const at = stepIndex(order.status);
  const next = cancelled ? null : nextStep(order.status);
  const late = !!order.dueOn && order.status !== "delivered" && !cancelled && order.dueOn < todayIST();
  const short = order.deliveredCopies !== null && order.copies > 0 && order.deliveredCopies < order.copies;
  return (
    <article className={`card p-4 text-sm ${pending ? "opacity-60" : ""}`} aria-label={`Print order: ${order.printer}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{order.printer}</h3>
          <div className="text-xs text-neutral-600">
            {[order.contactName, order.phone, `${order.copies} copies`, order.dueOn ? `delivery by ${new Date(`${order.dueOn}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : null]
              .filter(Boolean)
              .join(" · ")}
          </div>
          <div className="mt-1 text-xs text-neutral-500">{Object.values(order.specs).filter(Boolean).join(" · ")}</div>
        </div>
        <div className="text-right">
          <div className="font-semibold">{order.finalInr !== null ? inr(order.finalInr) : order.quoteInr !== null ? inr(order.quoteInr) : "No quote yet"}</div>
          <div className="text-xs text-neutral-500">{order.finalInr !== null ? "final bill" : order.quoteInr !== null ? "quote" : ""}</div>
          {order.paidOn ? (
            <div className="text-xs text-emerald-800">
              ✓ Paid <button className="text-neutral-500 underline" onClick={() => run(() => setPrintPaid(order.id, null))}>Undo</button>
            </div>
          ) : (
            (order.finalInr ?? order.quoteInr) !== null && (
              <button className="mt-1 rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-2 py-0.5 text-xs" onClick={() => run(() => setPrintPaid(order.id, todayIST()))}>Mark paid</button>
            )
          )}
        </div>
      </div>

      {cancelled ? (
        <div className="mt-3 rounded bg-neutral-100 px-3 py-2 text-neutral-600">Cancelled</div>
      ) : (
        <ol className="mt-3 grid grid-cols-4 gap-1 text-[11px] lg:grid-cols-8" aria-label="Steps">
          {PRINT_STEPS.map((s, i) => (
            <li key={s.key} className={`rounded px-1.5 py-1 ${i <= at ? "bg-[#1b365d] text-white" : "bg-neutral-100 text-neutral-500"}`} aria-current={i === at ? "step" : undefined}>
              <div className="font-semibold">{s.label}</div>
              <div>{order.steps[s.key] ? new Date(`${order.steps[s.key]}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : " "}</div>
            </li>
          ))}
        </ol>
      )}
      {(late || short) && (
        <div className="mt-2 text-xs text-rose-700">
          {late && "Past the delivery date. "}
          {short && `Only ${order.deliveredCopies} of ${order.copies} copies delivered.`}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3 text-xs">
        {next && (
          <>
            <input type="date" aria-label="Step date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded border px-1.5 py-1" />
            <button className="rounded bg-[#1b365d] px-3 py-1.5 font-semibold text-white" onClick={() => run(() => setPrintStep(order.id, next, date))}>
              Mark: {stepLabel(next)}
            </button>
          </>
        )}
        {at > 0 && !cancelled && (
          <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-2 py-1" onClick={() => run(() => setPrintStep(order.id, PRINT_STEPS[at - 1].key, order.steps[PRINT_STEPS[at - 1].key] ?? date))}>
            Step back
          </button>
        )}
        {(order.status === "approved" || order.status === "files_sent") && (
          <a href={exportHref} className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-2 py-1 text-[#006398]">Get print PDF</a>
        )}
        <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-2 py-1" onClick={() => setEditing(!editing)}>{editing ? "Close" : "Edit"}</button>
        {cancelled ? (
          <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-2 py-1" onClick={() => run(() => setPrintStep(order.id, "quote_requested", todayIST()))}>Reopen</button>
        ) : (
          <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-2 py-1" onClick={() => run(() => setPrintStep(order.id, "cancelled", todayIST()))}>Cancel order</button>
        )}
        {cancelled && <button className="text-rose-700 underline" onClick={() => run(() => deletePrintOrder(order.id))}>Delete</button>}
      </div>
      {order.notes && !editing && <p className="mt-2 text-xs text-neutral-600">{order.notes}</p>}
      {editing && (
        <div className="mt-3 border-t pt-3">
          <OrderForm initial={order} pending={pending} onSave={(v) => run(async () => { await updatePrintOrder(order.id, v); setEditing(false); })} />
        </div>
      )}
      {error && <div className="mt-2 text-xs text-rose-700">{error}</div>}
    </article>
  );
}
