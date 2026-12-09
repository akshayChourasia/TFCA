import Link from "next/link";
import { headers } from "next/headers";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { readOnlyReason } from "@/lib/issue-state";
import { PIPELINE, PREMIUM_SLOTS, SLOTS, SLOT_LABELS, artworkDpi, bookingStage, inr, type Slot } from "@/lib/money";
import { RateCardEditor } from "@/components/AdsManager";
import { AdTargetEditor, BatchInvoicesButton, NewDealForm, PipelineCard, RenewalActions, type CardBooking } from "@/components/CrmTools";
import { Register } from "./Register";
import { Icon } from "@/components/Shell";

export const dynamic = "force-dynamic";

const VIEWS = [
  { key: "pipeline", label: "Pipeline" },
  { key: "register", label: "Register" },
  { key: "rates", label: "Rate card" },
] as const;

const SOLD = ["confirmed", "artwork_received", "artwork_approved", "paid"] as const;
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export default async function AdvertisersPage({ searchParams }: PageProps<"/advertisers">) {
  const user = await requireUser();
  if (!can(user.role, "ads.manage")) return <div className="p-4 md:p-8 text-neutral-600">Only admins and ad managers can see advertisers and invoices.</div>;
  const sp = await searchParams;
  const view = VIEWS.some((v) => v.key === sp.view) ? (sp.view as (typeof VIEWS)[number]["key"]) : "pipeline";
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const dueOnly = sp.due === "1";
  const org = user.org;

  const issues = await db.query.issues.findMany({
    where: and(eq(schema.issues.orgId, org.id), isNull(schema.issues.deletedAt)),
    orderBy: [desc(schema.issues.year), desc(schema.issues.createdAt)],
  });
  const issue = issues.find((i) => i.id === sp.issue) ?? issues.find((i) => !i.archivedAt) ?? issues[0];
  const tabs = (
    <nav className="flex gap-1 border-b text-sm" aria-label="CRM views">
      {VIEWS.map((v) => (
        <Link
          key={v.key}
          href={`/advertisers?view=${v.key}${issue ? `&issue=${issue.id}` : ""}`}
          className={`px-3 py-2 ${view === v.key ? "border-b-2 border-[#1b365d] font-semibold" : "text-neutral-600"}`}
        >
          {v.label}
        </Link>
      ))}
    </nav>
  );
  const header = (
    <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl bg-gradient-to-br from-surface-low to-surface-mid p-5 md:p-6 shadow-[0px_1px_8px_0px_rgba(0,0,0,0.04)]">
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.66px] text-secondary"><Icon name="campaign" className="text-[14px]" />Advertisers & CRM pipeline</div>
<h1 className="font-serif text-2xl md:text-3xl font-bold tracking-[-0.5px] text-primary">Advertisers & CRM</h1>
        <p className="mt-1 text-sm text-neutral-600">Bookings from first call to paid, proofs approved on WhatsApp, and last year&apos;s advertisers to renew.</p>
      </div>
      {issues.length > 1 && (
        <form className="text-sm" action="/advertisers">
          <input type="hidden" name="view" value={view} />
          <label>
            Issue{" "}
            <select name="issue" defaultValue={issue?.id} className="rounded border px-2 py-1.5">
              {issues.map((i) => (
                <option key={i.id} value={i.id}>{i.title} {i.year}</option>
              ))}
            </select>
          </label>{" "}
          <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-2 py-1.5">Show</button>
        </form>
      )}
    </div>
  );

  if (view === "register" || !issue) {
    return (
      <div className="space-y-6 p-4 md:p-8">
        {header}
        {tabs}
        {!issue && view !== "register" && <p className="text-sm text-neutral-600">Create an issue to start booking ads.</p>}
        <Register org={org} />
      </div>
    );
  }

  const [advertisers, bookings, rates] = await Promise.all([
    db.query.advertisers.findMany({ where: eq(schema.advertisers.orgId, org.id), orderBy: asc(schema.advertisers.businessName) }),
    db.query.adBookings.findMany({ where: and(eq(schema.adBookings.orgId, org.id), eq(schema.adBookings.issueId, issue.id)), orderBy: asc(schema.adBookings.createdAt) }),
    db.query.rateCard.findMany({ where: eq(schema.rateCard.issueId, issue.id) }),
  ]);
  const invoices = bookings.length ? await db.query.invoices.findMany({ where: inArray(schema.invoices.bookingId, bookings.map((b) => b.id)) }) : [];
  const pageRows = await db.query.pages.findMany({ where: eq(schema.pages.issueId, issue.id), orderBy: asc(schema.pages.position), columns: { id: true } });
  const pageNo = (id: string | null) => (id ? pageRows.findIndex((p) => p.id === id) + 1 || null : null);
  const nameOf = (id: string) => advertisers.find((a) => a.id === id);
  const sold = bookings.filter((b) => (SOLD as readonly string[]).includes(b.status));

  // Money
  const booked = sold.reduce((n, b) => n + b.priceInr, 0);
  const paidInv = invoices.filter((i) => i.paidAt);
  const collected = paidInv.reduce((n, i) => n + i.amountInr, 0);
  const outstanding = Math.max(0, booked - collected);
  const target = issue.adTargetInr;
  const pct = (a: number, b: number) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);
  const premium = PREMIUM_SLOTS.map((s) => ({ slot: s, sold: sold.some((b) => b.slot === s) }));
  const counts = { full: 0, half: 0, quarter: 0 } as Record<string, number>;
  for (const b of sold) if (b.slot in counts) counts[b.slot]++;
  const toInvoice = sold.filter((b) => b.status !== "paid" && b.priceInr > 0 && !invoices.some((i) => i.bookingId === b.id)).length;

  // Renewals: advertisers from the previous issue who haven't booked this one.
  const prevIssue = issues.filter((i) => i.year < issue.year).sort((a, b) => b.year - a.year)[0];
  const prevBookings = prevIssue
    ? await db.query.adBookings.findMany({ where: and(eq(schema.adBookings.issueId, prevIssue.id), inArray(schema.adBookings.status, [...SOLD])) })
    : [];
  const prevAdvertisers = [...new Set(prevBookings.map((b) => b.advertiserId))];
  // Re-signed means a confirmed booking; anyone already in the pipeline drops off the "to ask" list.
  const rebooked = prevAdvertisers.filter((a) => sold.some((b) => b.advertiserId === a));
  const inPipeline = (a: string) => bookings.some((b) => b.advertiserId === a && b.status !== "cancelled");
  const toRenew = prevAdvertisers
    .filter((a) => !inPipeline(a))
    .map((a) => {
      const last = prevBookings.filter((b) => b.advertiserId === a).sort((x, y) => y.priceInr - x.priceInr)[0];
      return { adv: nameOf(a)!, slot: last.slot, price: last.priceInr };
    })
    .filter((r) => r.adv);

  // Cards
  const t = today();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const origin = `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https")}://${host}`;
  const cards = bookings
    .map((b) => {
      const inv = invoices.find((i) => i.bookingId === b.id);
      const adv = nameOf(b.advertiserId);
      const card: CardBooking & { stage: ReturnType<typeof bookingStage> } = {
        id: b.id,
        stage: bookingStage(b),
        advertiser: adv?.businessName ?? "?",
        phone: adv?.phone ?? null,
        slot: b.slot,
        priceInr: b.priceInr,
        status: b.status,
        page: pageNo(b.pageId),
        artworkUrl: b.artworkUrl,
        dpi: artworkDpi(b.slot, b.artworkWidthPx),
        followUpOn: b.followUpOn,
        overdue: !!b.followUpOn && b.followUpOn <= t,
        notes: b.notes,
        proofToken: b.proofExpiresAt && b.proofExpiresAt > new Date() ? b.proofToken : null,
        proofSentAt: b.proofSentAt?.toISOString() ?? null,
        proofDecision: b.proofDecision,
        proofByName: b.proofByName,
        proofComment: b.proofComment,
        invoice: inv ? { number: inv.number, paid: !!inv.paidAt, method: inv.paymentMethod, ref: inv.paymentRef } : null,
      };
      return card;
    })
    .filter((c) => !q || c.advertiser.toLowerCase().includes(q) || c.invoice?.number.toLowerCase().includes(q) || c.invoice?.ref?.toLowerCase().includes(q))
    .filter((c) => !dueOnly || c.overdue);
  const dueCount = bookings.filter((b) => b.followUpOn && b.followUpOn <= t && b.status !== "cancelled" && b.status !== "paid").length;
  const readOnly = !!readOnlyReason(issue);

  return (
    <div className="space-y-6 p-4 md:p-8">
      {header}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <section className="card p-4" aria-label="Revenue">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Booked vs target
            {target ? <span className="rounded bg-sky-100 px-1.5 py-0.5 text-sky-800">{pct(booked, target)}%</span> : null}
          </div>
          <div className="mt-1 text-2xl font-bold text-primary">{inr(booked)}</div>
          {target ? (
            <>
              <div className="mt-2 h-2 overflow-hidden rounded bg-neutral-100">
                <div className="h-full bg-[#1b365d]" style={{ width: `${pct(booked, target)}%` }} />
              </div>
              <div className="mt-1 flex justify-between text-xs text-neutral-600">
                <span>Target {inr(target)}</span>
                <span>{booked >= target ? "Reached" : `${inr(target - booked)} to go`}</span>
              </div>
            </>
          ) : null}
          <div className="mt-1">
            <AdTargetEditor issueId={issue.id} targetInr={target} />
          </div>
        </section>
        <section className="card p-4" aria-label="Collected">
          <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Collected</div>
          <div className="mt-1 text-2xl font-bold text-primary">{inr(collected)}</div>
          <div className="mt-2 flex h-2 overflow-hidden rounded bg-neutral-100">
            <div className="h-full bg-emerald-600" style={{ width: `${pct(collected, booked)}%` }} />
            <div className="h-full bg-amber-500" style={{ width: `${pct(outstanding, booked)}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-xs text-neutral-600">
            <span>{paidInv.length} paid</span>
            <span className={outstanding ? "text-amber-700" : ""}>Outstanding {inr(outstanding)}</span>
          </div>
        </section>
        <section className="card p-4" aria-label="Ad inventory">
          <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Ad inventory</div>
          <div className="mt-1 text-2xl font-bold text-primary">{sold.length} <span className="text-base font-normal text-neutral-500">ads sold</span></div>
          <div className="mt-2 flex flex-wrap gap-1 text-[11px]">
            {premium.map((p) => (
              <span key={p.slot} className={`rounded px-1.5 py-0.5 ${p.sold ? "bg-[#1b365d] text-white" : "bg-emerald-50 text-emerald-800"}`}>
                {SLOT_LABELS[p.slot]}: {p.sold ? "sold" : "open"}
              </span>
            ))}
            <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-neutral-700">
              {counts.full} full · {counts.half} half · {counts.quarter} quarter
            </span>
          </div>
        </section>
        <section className="card p-4" aria-label="Renewals">
          <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">{prevIssue ? `${prevIssue.year} renewals` : "Renewals"}</div>
          {prevIssue ? (
            <>
              <div className="mt-1 text-2xl font-bold text-primary">
                {rebooked.length} / {prevAdvertisers.length} <span className="text-base font-normal text-neutral-500">re-signed</span>
              </div>
              <div className="mt-1 text-xs text-neutral-600">{toRenew.length ? `${toRenew.length} still to ask, see below` : rebooked.length < prevAdvertisers.length ? "The rest are in the pipeline" : "Everyone from last year is back"}</div>
            </>
          ) : (
            <div className="mt-1 text-sm text-neutral-500">Renewals appear once there is an earlier issue.</div>
          )}
        </section>
      </div>

      {tabs}

      {view === "rates" ? (
        <section>
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-primary">Rate card for {issue.title} {issue.year}</h2>
            <Link href={`/issues/${issue.id}/rate-card`} className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5 text-sm">Rate card PDF</Link>
          </div>
          <RateCardEditor issueId={issue.id} rates={SLOTS.map((s) => ({ slot: s, label: SLOT_LABELS[s], priceInr: rates.find((r) => r.slot === s)?.priceInr ?? null }))} />
          <table className="mt-4 w-full max-w-2xl card text-sm">
            <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
              <tr>
                <th className="px-3 py-2">Space</th>
                <th className="px-3 py-2 text-right">Sold</th>
                <th className="px-3 py-2 text-right">Booked value</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {SLOTS.map((s: Slot) => {
                const these = sold.filter((b) => b.slot === s);
                return (
                  <tr key={s}>
                    <td className="px-3 py-2">{SLOT_LABELS[s]}</td>
                    <td className="px-3 py-2 text-right">{these.length}</td>
                    <td className="px-3 py-2 text-right">{inr(these.reduce((n, b) => n + b.priceInr, 0))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {!readOnly && <NewDealForm issueId={issue.id} advertisers={advertisers.map((a) => ({ id: a.id, name: a.businessName }))} takenSlots={premium.filter((p) => p.sold).map((p) => p.slot)} />}
            <BatchInvoicesButton issueId={issue.id} count={toInvoice} />
            <Link
              href={`/advertisers?view=pipeline&issue=${issue.id}${dueOnly ? "" : "&due=1"}`}
              className={`rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5 ${dueOnly ? "border-[#1b365d] bg-sky-50" : "bg-white"}`}
            >
              Follow-ups due{dueCount ? ` (${dueCount})` : ""}
            </Link>
            <a href={`/api/invoices/export?issue=${issue.id}`} className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5">Export invoices (GST)</a>
            <Link href={`/issues/${issue.id}/rate-card`} className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5">Rate card PDF</Link>
            <form action="/advertisers" className="ml-auto flex gap-1">
              <input type="hidden" name="issue" value={issue.id} />
              <input name="q" defaultValue={q} placeholder="Search advertiser, invoice, UTR" className="w-64 rounded border px-3 py-1.5" aria-label="Search bookings" />
            </form>
          </div>

          <div className="grid gap-3 overflow-x-auto lg:grid-cols-5">
            {PIPELINE.map((col, i) => {
              const these = cards.filter((c) => c.stage === col.key);
              return (
                <section key={col.key} className="min-w-56 rounded-lg bg-neutral-100 p-2" aria-label={col.label}>
                  <h2 className="px-1 text-sm font-semibold">
                    {i + 1}. {col.label} <span className="font-normal text-neutral-500">({these.length})</span>
                  </h2>
                  <p className="px-1 pb-2 text-[11px] text-neutral-500">{col.help}</p>
                  <ul className="space-y-2">
                    {these.map((c) => (
                      <PipelineCard key={c.id} b={c} origin={origin} orgName={org.shortName} />
                    ))}
                    {these.length === 0 && <li className="px-1 text-xs text-neutral-500">Nothing here</li>}
                  </ul>
                </section>
              );
            })}
          </div>
          {cards.some((c) => c.stage === null) && (
            <p className="text-xs text-neutral-500">{cards.filter((c) => c.stage === null).length} cancelled booking(s) are hidden. They stay in the issue&apos;s Ads & invoices page.</p>
          )}

          {prevIssue && toRenew.length > 0 && (
            <section className="card p-4" aria-label="Renewals to ask">
              <h2 className="font-bold text-primary">
                {prevIssue.year} advertisers to renew for {issue.year}
              </h2>
              <p className="text-xs text-neutral-500">The WhatsApp button opens a ready message. Sending to everyone at once needs the WhatsApp Business API (coming later).</p>
              <ul className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {toRenew.map((r) => (
                  <li key={r.adv.id} className="rounded border p-3 text-sm">
                    <div className="font-semibold">{r.adv.businessName}</div>
                    <div className="text-xs text-neutral-600">
                      {prevIssue.year}: {SLOT_LABELS[r.slot]} ({inr(r.price)})
                    </div>
                    <div className="mt-2">
                      <RenewalActions
                        issueId={issue.id}
                        advertiserId={r.adv.id}
                        phone={r.adv.phone}
                        name={r.adv.contactName || r.adv.businessName}
                        slot={r.slot}
                        lastPrice={r.price}
                        lastYear={prevIssue.year}
                        year={issue.year}
                        orgName={org.shortName}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
