"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createBooking, issueAllInvoices, revokeProof, sendProof, setAdTarget, setFollowUp, updateBooking } from "@/app/(studio)/ads-actions";
import { BOOKING_STATUS_LABELS, SLOT_LABELS, inr, type BookingStatus, type Slot } from "@/lib/money";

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

const waLink = (phone: string | null, text: string) =>
  `https://wa.me/${phone ? `91${phone.replace(/\D/g, "").slice(-10)}` : ""}?text=${encodeURIComponent(text)}`;

export type CardBooking = {
  id: string;
  advertiser: string;
  phone: string | null;
  slot: Slot;
  priceInr: number;
  status: BookingStatus;
  page: number | null;
  artworkUrl: string | null;
  dpi: number | null;
  followUpOn: string | null;
  overdue: boolean;
  notes: string | null;
  proofToken: string | null;
  proofSentAt: string | null;
  proofDecision: "approved" | "changes" | null;
  proofByName: string | null;
  proofComment: string | null;
  invoice: { number: string; paid: boolean; method: string | null; ref: string | null } | null;
};

/** One booking on the pipeline board. */
export function PipelineCard({ b, origin, orgName }: { b: CardBooking; origin: string; orgName: string }) {
  const { pending, error, run } = useRun();
  const [open, setOpen] = useState<"follow" | "proof" | null>(null);
  const [on, setOn] = useState(b.followUpOn ?? "");
  const [notes, setNotes] = useState(b.notes ?? "");
  const proofUrl = b.proofToken ? `${origin}/proof/${b.proofToken}` : null;
  const lowRes = b.dpi !== null && b.dpi < 250;
  return (
    <li className={`card p-3 text-sm shadow-sm ${pending ? "opacity-60" : ""}`} aria-label={b.advertiser}>
      <div className="flex items-start justify-between gap-2">
        <div className="font-semibold">{b.advertiser}</div>
        {b.priceInr > 0 && <div className="shrink-0 text-xs font-semibold text-[#006398]">{inr(b.priceInr)}</div>}
      </div>
      <div className="mt-1 flex flex-wrap gap-1 text-[11px]">
        <span className="rounded bg-sky-100 px-1.5 py-0.5 text-sky-900">
          {SLOT_LABELS[b.slot]}
          {b.page ? ` · page ${b.page}` : ""}
        </span>
        {b.followUpOn && (
          <span className={`rounded px-1.5 py-0.5 ${b.overdue ? "bg-rose-100 text-rose-800" : "bg-neutral-100 text-neutral-700"}`}>
            Follow up {new Date(`${b.followUpOn}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
          </span>
        )}
      </div>
      {b.notes && <div className="mt-1 text-xs text-neutral-600">{b.notes}</div>}
      {b.artworkUrl && (
        <div className="mt-2 flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={b.artworkUrl} alt="" className="h-12 w-10 rounded border object-cover" />
          <span className={`text-xs ${lowRes ? "font-semibold text-rose-700" : "text-neutral-600"}`}>
            {b.dpi === null ? "Size unknown" : lowRes ? `${b.dpi} dpi: ask for a sharper file` : `${b.dpi} dpi`}
          </span>
        </div>
      )}
      {b.proofDecision === "changes" && <div className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">Changes asked by {b.proofByName}: “{b.proofComment}”</div>}
      {b.proofDecision === "approved" && <div className="mt-2 text-xs text-emerald-800">✓ Proof approved by {b.proofByName}</div>}
      {!b.proofDecision && b.proofSentAt && <div className="mt-2 text-xs text-neutral-600">Proof sent {new Date(b.proofSentAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, awaiting answer</div>}
      {b.invoice && (
        <div className={`mt-1 text-xs ${b.invoice.paid ? "text-emerald-800" : "text-rose-700"}`}>
          {b.invoice.paid ? `✓ Paid${b.invoice.method ? ` by ${b.invoice.method}` : ""}${b.invoice.ref ? ` · ${b.invoice.ref}` : ""}` : `Invoice ${b.invoice.number} unpaid`}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t pt-2 text-xs">
        <select
          aria-label="Stage"
          className="rounded border px-1.5 py-1"
          value={b.status}
          disabled={pending}
          onChange={(e) => run(() => updateBooking(b.id, { status: e.target.value }))}
        >
          {Object.entries(BOOKING_STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-2 py-1" onClick={() => setOpen(open === "follow" ? null : "follow")}>Follow-up</button>
        {b.artworkUrl && (
          <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-2 py-1" onClick={() => setOpen(open === "proof" ? null : "proof")}>
            Proof link
          </button>
        )}
        <label className="cursor-pointer rounded border px-2 py-1">
          {b.artworkUrl ? "New artwork" : "Artwork"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              run(async () => {
                const fd = new FormData();
                fd.append("file", file);
                const res = await fetch("/api/uploads", { method: "POST", body: fd });
                const body = (await res.json()) as { url?: string; error?: string };
                if (!res.ok || !body.url) throw new Error(body.error ?? "Upload failed");
                await updateBooking(b.id, { artworkUrl: body.url });
              });
            }}
          />
        </label>
      </div>

      {open === "follow" && (
        <form
          className="mt-2 space-y-1.5 rounded bg-neutral-50 p-2 text-xs"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await setFollowUp(b.id, { on: on || null, notes });
              setOpen(null);
            });
          }}
        >
          <label className="block">
            Follow up on
            <input type="date" value={on} onChange={(e) => setOn(e.target.value)} className="mt-0.5 block w-full rounded border px-2 py-1" />
          </label>
          <label className="block">
            Note
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Spoke to owner, call after Diwali" className="mt-0.5 block w-full rounded border px-2 py-1" />
          </label>
          <button className="rounded bg-[#1b365d] px-2 py-1 font-semibold text-white">Save</button>
        </form>
      )}
      {open === "proof" && (
        <div className="mt-2 space-y-1.5 rounded bg-neutral-50 p-2 text-xs">
          {proofUrl ? (
            <>
              <div className="break-all font-mono">{proofUrl}</div>
              <div className="flex flex-wrap gap-2">
                <a
                  className="font-semibold text-emerald-800 underline"
                  target="_blank"
                  rel="noreferrer"
                  href={waLink(b.phone, `Namaste! Here is the proof of your ${SLOT_LABELS[b.slot].toLowerCase()} ad in the ${orgName} magazine. Please check it and tap Approve: ${proofUrl}`)}
                >
                  Send on WhatsApp
                </a>
                <button className="underline" onClick={() => navigator.clipboard.writeText(proofUrl)}>Copy</button>
                <button className="underline" onClick={() => run(() => sendProof(b.id))}>New link</button>
                <button className="text-rose-700 underline" onClick={() => run(() => revokeProof(b.id))}>Turn off</button>
              </div>
            </>
          ) : (
            <button className="rounded bg-[#1b365d] px-2 py-1 font-semibold text-white" onClick={() => run(() => sendProof(b.id))}>
              Create proof link
            </button>
          )}
          <p className="text-neutral-500">The advertiser opens the link without logging in and taps Approve or asks for changes. Links last 30 days.</p>
        </div>
      )}
      {error && <div className="mt-1 text-xs text-rose-700">{error}</div>}
    </li>
  );
}

export function AdTargetEditor({ issueId, targetInr }: { issueId: string; targetInr: number | null }) {
  const { pending, error, run } = useRun();
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(targetInr?.toString() ?? "");
  if (!editing)
    return (
      <button className="text-xs text-[#006398] underline" onClick={() => setEditing(true)}>
        {targetInr ? "Change target" : "Set a target"}
      </button>
    );
  return (
    <form
      className="flex items-center gap-1 text-xs"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await setAdTarget(issueId, v === "" ? null : Number(v));
          setEditing(false);
        });
      }}
    >
      ₹
      <input aria-label="Revenue target" type="number" min={0} step={1000} value={v} onChange={(e) => setV(e.target.value)} className="w-28 rounded border px-1.5 py-0.5" />
      <button disabled={pending} className="rounded bg-[#1b365d] px-2 py-0.5 font-semibold text-white">Save</button>
      {error && <span className="text-rose-700">{error}</span>}
    </form>
  );
}

export function NewDealForm({ issueId, advertisers, takenSlots }: { issueId: string; advertisers: { id: string; name: string }[]; takenSlots: Slot[] }) {
  const { pending, error, run } = useRun();
  const [open, setOpen] = useState(false);
  const [adv, setAdv] = useState(advertisers[0]?.id ?? "");
  const [slot, setSlot] = useState<Slot>("full");
  const [stage, setStage] = useState<"lead" | "confirmed">("lead");
  if (!open)
    return (
      <button className="rounded bg-[#1b365d] px-3 py-1.5 font-semibold text-white" onClick={() => setOpen(true)}>
        + New booking
      </button>
    );
  return (
    <form
      className="flex w-full flex-wrap items-end gap-3 card p-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await createBooking(issueId, adv, slot, { asLead: stage === "lead" });
          setOpen(false);
        });
      }}
    >
      {advertisers.length === 0 ? (
        <span>Add the business in the Register tab first.</span>
      ) : (
        <>
          <label>
            Advertiser
            <select value={adv} onChange={(e) => setAdv(e.target.value)} className="mt-1 block rounded border px-2 py-1.5">
              {advertisers.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </label>
          <label>
            Size
            <select value={slot} onChange={(e) => setSlot(e.target.value as Slot)} className="mt-1 block rounded border px-2 py-1.5">
              {Object.entries(SLOT_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                  {takenSlots.includes(k as Slot) ? " (sold)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            Stage
            <select value={stage} onChange={(e) => setStage(e.target.value as "lead" | "confirmed")} className="mt-1 block rounded border px-2 py-1.5">
              <option value="lead">Lead (not confirmed)</option>
              <option value="confirmed">Confirmed, slot reserved</option>
            </select>
          </label>
          <button disabled={pending} className="rounded bg-[#1b365d] px-4 py-2 font-semibold text-white disabled:opacity-50">
            Add
          </button>
        </>
      )}
      <button type="button" className="text-neutral-500 underline" onClick={() => setOpen(false)}>Cancel</button>
      {error && <span className="w-full text-rose-700">{error}</span>}
    </form>
  );
}

export function BatchInvoicesButton({ issueId, count }: { issueId: string; count: number }) {
  const { pending, error, run } = useRun();
  const router = useRouter();
  const [done, setDone] = useState<number | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5 disabled:opacity-50"
        disabled={pending || count === 0}
        title={count === 0 ? "Every confirmed booking already has an invoice" : undefined}
        onClick={() =>
          run(async () => {
            setDone(await issueAllInvoices(issueId));
            router.refresh();
          })
        }
      >
        Batch invoices{count ? ` (${count})` : ""}
      </button>
      {done !== null && <span className="text-xs text-emerald-800">Issued {done}</span>}
      {error && <span className="text-xs text-rose-700">{error}</span>}
    </span>
  );
}

/** A last-year advertiser who hasn't booked this year. */
export function RenewalActions(props: { issueId: string; advertiserId: string; phone: string | null; name: string; slot: Slot; lastPrice: number; lastYear: number; year: number; orgName: string }) {
  const { pending, error, run } = useRun();
  const [booked, setBooked] = useState(false);
  const msg = `Namaste ${props.name}! Thank you for your ${SLOT_LABELS[props.slot].toLowerCase()} ad in the ${props.orgName} magazine ${props.lastYear}. Bookings for ${props.year} are open. Shall we keep the same space for you?`;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <a className="rounded border border-emerald-300 px-2 py-1 font-semibold text-emerald-800" target="_blank" rel="noreferrer" href={waLink(props.phone, msg)}>
        Ping on WhatsApp
      </a>
      <button
        className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-2 py-1 disabled:opacity-50"
        disabled={pending || booked}
        onClick={() =>
          run(async () => {
            await createBooking(props.issueId, props.advertiserId, props.slot, { asLead: true });
            setBooked(true);
          })
        }
      >
        {booked ? "Added as lead" : "Add as lead"}
      </button>
      {error && <span className="text-rose-700">{error}</span>}
    </div>
  );
}
