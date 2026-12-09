import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { budgetSummary } from "@/lib/budget";
import { inr } from "@/lib/money";
import { AddLineButtons, BudgetLineRow, NewPrintOrder, PrintOrderCard, type LineRow, type OrderRow } from "@/components/BudgetTools";
import { Icon } from "@/components/Shell";

export const dynamic = "force-dynamic";

const SOLD = ["confirmed", "artwork_received", "artwork_approved", "paid"] as const;
const signed = (n: number) => (n < 0 ? `−${inr(-n)}` : inr(n));
const ymd = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d) : null);

export default async function BudgetPage(props: PageProps<"/issues/[issueId]/budget">) {
  const { issueId } = await props.params;
  const user = await requireUser();
  if (!can(user.role, "budget.manage")) return <div className="p-4 md:p-8 text-neutral-600">Only admins, chief editors and ad managers can see the budget.</div>;
  const issue = await db.query.issues.findFirst({ where: and(eq(schema.issues.id, issueId), eq(schema.issues.orgId, user.org.id)) });
  if (!issue || issue.deletedAt) notFound();

  const [lines, orders, bookings] = await Promise.all([
    db.query.budgetLines.findMany({ where: eq(schema.budgetLines.issueId, issue.id), orderBy: asc(schema.budgetLines.createdAt) }),
    db.query.printOrders.findMany({ where: eq(schema.printOrders.issueId, issue.id), orderBy: asc(schema.printOrders.createdAt) }),
    db.query.adBookings.findMany({ where: and(eq(schema.adBookings.issueId, issue.id), inArray(schema.adBookings.status, [...SOLD])) }),
  ]);
  const invoices = bookings.length ? await db.query.invoices.findMany({ where: inArray(schema.invoices.bookingId, bookings.map((b) => b.id)) }) : [];
  const ads = {
    booked: bookings.reduce((n, b) => n + b.priceInr, 0),
    collected: invoices.filter((i) => i.paidAt).reduce((n, i) => n + i.amountInr, 0),
  };
  const sum = budgetSummary(lines, orders, ads);
  const row = (l: (typeof lines)[number]): LineRow => ({
    id: l.id,
    kind: l.kind,
    category: l.category,
    description: l.description,
    vendor: l.vendor,
    plannedInr: l.plannedInr,
    actualInr: l.actualInr,
    paidOn: ymd(l.paidAt),
    paymentMethod: l.paymentMethod,
    paymentRef: l.paymentRef,
  });
  const orderRows: OrderRow[] = orders.map((o) => ({ ...o, paidOn: ymd(o.paidAt) }));
  const canAds = can(user.role, "ads.manage");
  const live = orders.filter((o) => o.status !== "cancelled");

  const head = (
    <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
      <tr>
        <th className="px-3 py-2">Category</th>
        <th className="px-3 py-2">What for</th>
        <th className="px-3 py-2">{"Vendor / from"}</th>
        <th className="px-3 py-2 text-right">Planned</th>
        <th className="px-3 py-2 text-right">Actual</th>
        <th className="px-3 py-2">Paid</th>
        <th />
      </tr>
    </thead>
  );

  return (
    <div className="space-y-6 p-4 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl bg-gradient-to-br from-surface-low to-surface-mid p-5 md:p-6 shadow-[0px_1px_8px_0px_rgba(0,0,0,0.04)]">
        <div>
          <Link href={`/issues/${issue.id}`} className="text-sm text-neutral-500 hover:underline">← Flatplan</Link>
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.66px] text-secondary"><Icon name="payments" className="text-[14px]" />Budget & printing</div>
<h1 className="mt-1 font-serif text-2xl md:text-3xl font-bold tracking-[-0.5px] text-primary">Budget & printing</h1>
          <p className="mt-1 text-sm text-neutral-600">{issue.title} {issue.year}: what the issue costs, what comes in, and the print order to delivery.</p>
        </div>
        <a href={`/api/issues/${issue.id}/budget`} className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5 text-sm">Export budget (CSV)</a>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <section className="card p-4" aria-label="Costs">
          <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Costs</div>
          <div className="mt-1 text-2xl font-bold text-primary">{inr(sum.expectedCost)}</div>
          <div className="text-xs text-neutral-600">Planned {inr(sum.plannedCost)} · paid {inr(sum.paidCost)}</div>
        </section>
        <section className="card p-4" aria-label="Income">
          <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Income</div>
          <div className="mt-1 text-2xl font-bold text-primary">{inr(sum.expectedIncome)}</div>
          <div className="text-xs text-neutral-600">Received {inr(sum.received)} · ads {inr(ads.booked)}</div>
        </section>
        <section className={`rounded-lg border p-4 ${sum.expectedBalance < 0 ? "border-rose-300 bg-rose-50" : "bg-white"}`} aria-label="Balance">
          <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Expected balance</div>
          <div className={`mt-1 text-2xl font-semibold ${sum.expectedBalance < 0 ? "text-rose-700" : "text-emerald-700"}`}>
            {signed(sum.expectedBalance)}
          </div>
          <div className="text-xs text-neutral-600">{sum.expectedBalance < 0 ? "Short once everything is paid" : "Left over once everything is paid and collected"} · cash in hand {signed(sum.cashBalance)}</div>
        </section>
        <section className="card p-4" aria-label="Cost per copy">
          <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Cost per copy</div>
          <div className="mt-1 text-2xl font-bold text-primary">{sum.costPerCopy !== null ? inr(sum.costPerCopy) : "—"}</div>
          <div className="text-xs text-neutral-600">{sum.copies ? `${sum.copies} copies on order` : "Add a print order with the number of copies"}</div>
        </section>
      </div>

      <section className="space-y-3" aria-label="Print orders">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-primary">Print orders</h2>
          <NewPrintOrder issueId={issue.id} copiesHint={null} />
        </div>
        {orderRows.length === 0 && <p className="text-sm text-neutral-500">No print order yet. Ask two or three presses for quotes and add each one here.</p>}
        {orderRows.map((o) => (
          <PrintOrderCard key={o.id} order={o} exportHref={`/issues/${issue.id}/export`} />
        ))}
      </section>

      <section className="space-y-2" aria-label="Costs table">
        <h2 className="text-lg font-bold text-primary">Costs</h2>
        <div className="overflow-x-auto card">
          <table className="w-full text-sm">
            {head}
            <tbody className="divide-y">
              {live.map((o) => (
                <tr key={o.id} className="bg-sky-50/50 text-neutral-700">
                  <td className="px-3 py-2">Printing</td>
                  <td className="px-3 py-2">{o.copies} copies (from print order)</td>
                  <td className="px-3 py-2">{o.printer}</td>
                  <td className="px-3 py-2 text-right">{o.quoteInr !== null ? inr(o.quoteInr) : "—"}</td>
                  <td className="px-3 py-2 text-right">{o.finalInr !== null ? inr(o.finalInr) : "—"}</td>
                  <td className="px-3 py-2 text-xs">{o.paidAt ? "✓ Paid" : ""}</td>
                  <td />
                </tr>
              ))}
              {lines.filter((l) => l.kind === "expense").map((l) => (
                <BudgetLineRow key={l.id} line={row(l)} />
              ))}
              {lines.every((l) => l.kind !== "expense") && live.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-4 text-neutral-500">No costs yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <AddLineButtons issueId={issue.id} kind="expense" usual />
      </section>

      <section className="space-y-2" aria-label="Income table">
        <h2 className="text-lg font-bold text-primary">Income</h2>
        <div className="overflow-x-auto card">
          <table className="w-full text-sm">
            {head}
            <tbody className="divide-y">
              <tr className="bg-sky-50/50 text-neutral-700">
                <td className="px-3 py-2">Advertising</td>
                <td className="px-3 py-2">
                  {bookings.length} {bookings.length === 1 ? "ad" : "ads"} booked{canAds && <> · <Link href={`/advertisers?issue=${issue.id}`} className="text-[#006398] underline">open CRM</Link></>}
                </td>
                <td className="px-3 py-2" />
                <td className="px-3 py-2 text-right">{inr(ads.booked)}</td>
                <td className="px-3 py-2 text-right">{inr(ads.collected)}</td>
                <td className="px-3 py-2 text-xs">{ads.booked ? `${Math.round((ads.collected / ads.booked) * 100)}% collected` : ""}</td>
                <td />
              </tr>
              {lines.filter((l) => l.kind === "income").map((l) => (
                <BudgetLineRow key={l.id} line={row(l)} />
              ))}
            </tbody>
          </table>
        </div>
        <AddLineButtons issueId={issue.id} kind="income" />
      </section>
    </div>
  );
}
