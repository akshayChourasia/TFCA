import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { SLOT_LABELS } from "@/lib/money";

export const runtime = "nodejs";

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
const day = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d) : "");

/** Invoice register for the accountant (GST filing): one row per invoice, optionally for one issue. */
export async function GET(req: Request) {
  let user;
  try {
    user = await requirePermission("ads.manage");
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 403 });
  }
  const issueId = new URL(req.url).searchParams.get("issue");
  const bookings = await db.query.adBookings.findMany({
    where: issueId ? and(eq(schema.adBookings.orgId, user.org.id), eq(schema.adBookings.issueId, issueId)) : eq(schema.adBookings.orgId, user.org.id),
  });
  const ids = bookings.map((b) => b.id);
  const [invs, advs, issues] = await Promise.all([
    ids.length ? db.query.invoices.findMany({ where: inArray(schema.invoices.bookingId, ids), orderBy: asc(schema.invoices.issuedAt) }) : [],
    db.query.advertisers.findMany({ where: eq(schema.advertisers.orgId, user.org.id) }),
    db.query.issues.findMany({ where: eq(schema.issues.orgId, user.org.id) }),
  ]);
  const header = ["Invoice", "Date", "Advertiser", "GSTIN", "Address", "Ad", "Issue", "Amount (INR)", "Paid on", "Method", "Reference"];
  const lines = invs.map((i) => {
    const b = bookings.find((x) => x.id === i.bookingId)!;
    const a = advs.find((x) => x.id === b.advertiserId);
    const iss = issues.find((x) => x.id === b.issueId);
    return [i.number, day(i.issuedAt), a?.businessName, a?.gstin, a?.address, SLOT_LABELS[b.slot], iss ? `${iss.title} ${iss.year}` : "", i.amountInr, day(i.paidAt), i.paymentMethod, i.paymentRef]
      .map(cell)
      .join(",");
  });
  return new Response("﻿" + [header.map(cell).join(","), ...lines].join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${user.org.slug}-invoices.csv"` },
  });
}
