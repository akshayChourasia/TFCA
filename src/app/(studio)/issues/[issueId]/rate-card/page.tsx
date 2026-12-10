import { notFound } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { AD_SLOT_MM, PREMIUM_SLOTS, SLOTS, SLOT_LABELS, inr } from "@/lib/money";
import { PrintButton } from "@/components/PrintButton";

export const dynamic = "force-dynamic";

/** A printable rate card to share with businesses (Print, or save as PDF). */
export default async function RateCardPage(props: PageProps<"/issues/[issueId]/rate-card">) {
  const { issueId } = await props.params;
  const user = await requireUser();
  if (!can(user.role, "ads.manage")) return <div className="p-4 md:p-8 text-neutral-600">Only admins and ad managers can see the rate card.</div>;
  const issue = await db.query.issues.findFirst({ where: and(eq(schema.issues.id, issueId), eq(schema.issues.orgId, user.org.id)) });
  if (!issue) notFound();
  const [rates, sold] = await Promise.all([
    db.query.rateCard.findMany({ where: eq(schema.rateCard.issueId, issue.id) }),
    db.query.adBookings.findMany({
      where: and(eq(schema.adBookings.issueId, issue.id), inArray(schema.adBookings.status, ["confirmed", "artwork_received", "artwork_approved", "paid"])),
    }),
  ]);
  const org = user.org;
  return (
    <div className="p-4 md:p-8 print:p-0">
      <div className="mb-4 flex justify-end print:hidden">
        <PrintButton label="Print or save as PDF" />
      </div>
      <article className="mx-auto max-w-2xl card p-5 md:p-10 print:border-0 print:p-6">
        <div className="text-xs font-semibold uppercase tracking-widest text-[#8b1e2d]">{org.name}</div>
        <h1 className="mt-1 font-serif text-2xl md:text-3xl font-bold">
          {issue.title} {issue.year}
        </h1>
        <p className="mt-1 text-neutral-600">Advertising rate card{issue.editionLabel ? ` · ${issue.editionLabel}` : ""}</p>
        <table className="mt-6 w-full text-sm">
          <thead className="border-b text-left text-neutral-500">
            <tr>
              <th className="py-2">Space</th>
              <th className="py-2">Size</th>
              <th className="py-2 text-right">Rate</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {SLOTS.map((s) => {
              const r = rates.find((x) => x.slot === s);
              const gone = PREMIUM_SLOTS.includes(s) && sold.some((b) => b.slot === s);
              return (
                <tr key={s}>
                  <td className="py-2.5 font-medium">{SLOT_LABELS[s]}{gone && <span className="ml-2 rounded bg-neutral-200 px-1.5 text-xs text-neutral-700">Sold</span>}</td>
                  <td className="py-2.5 text-neutral-600">{AD_SLOT_MM[s].w - (AD_SLOT_MM[s].w > 200 ? 6 : 0)} × {AD_SLOT_MM[s].h - (AD_SLOT_MM[s].h > 290 ? 6 : 0)} mm</td>
                  <td className="py-2.5 text-right font-semibold">{r ? inr(r.priceInr) : "On request"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="mt-6 space-y-1 text-sm text-neutral-700">
          <p>Artwork: JPG or PNG at 300 dpi. Full pages need 3 mm bleed on every side.</p>
          <p>We send a proof link on WhatsApp before printing; nothing prints until you approve it.</p>
          {org.billing.upiId && <p>Payment by UPI to <strong>{org.billing.upiId}</strong>, cheque, bank transfer or cash. Receipts are issued for every payment.</p>}
          {org.billing.phone && <p>Bookings: {org.billing.phone}</p>}
        </div>
      </article>
    </div>
  );
}
