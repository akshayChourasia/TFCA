import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { stepLabel } from "@/lib/budget";

export const runtime = "nodejs";

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
const day = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d) : "");

/** The issue budget as CSV, for the treasurer or the association's accounts. */
export async function GET(_req: Request, ctx: RouteContext<"/api/issues/[issueId]/budget">) {
  const { issueId } = await ctx.params;
  let user;
  try {
    user = await requirePermission("budget.manage");
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 403 });
  }
  const issue = await db.query.issues.findFirst({ where: and(eq(schema.issues.id, issueId), eq(schema.issues.orgId, user.org.id)) });
  if (!issue) return Response.json({ error: "Issue not found" }, { status: 404 });
  const [lines, orders] = await Promise.all([
    db.query.budgetLines.findMany({ where: eq(schema.budgetLines.issueId, issue.id), orderBy: asc(schema.budgetLines.createdAt) }),
    db.query.printOrders.findMany({ where: eq(schema.printOrders.issueId, issue.id), orderBy: asc(schema.printOrders.createdAt) }),
  ]);
  const header = ["Type", "Category", "Description", "Vendor / from", "Planned (INR)", "Actual (INR)", "Paid on", "Method", "Reference"];
  const rows = [
    ...orders.map((o) => ["Cost", "Printing", `${o.copies} copies · ${o.status === "cancelled" ? "Cancelled" : stepLabel(o.status)}`, o.printer, o.quoteInr, o.finalInr, day(o.paidAt), "", ""]),
    ...lines.map((l) => [l.kind === "expense" ? "Cost" : "Income", l.category, l.description, l.vendor, l.plannedInr, l.actualInr, day(l.paidAt), l.paymentMethod, l.paymentRef]),
  ];
  return new Response("﻿" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${user.org.slug}-${issue.year}-budget.csv"` },
  });
}
