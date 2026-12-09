"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { PAYMENT_METHODS } from "@/lib/money";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, PRINT_STEPS, USUAL_EXPENSES } from "@/lib/budget";

const { budgetLines, printOrders, issues } = schema;
const PERM = "budget.manage" as const;

async function ownedIssue(issueId: string) {
  const user = await requirePermission(PERM);
  const issue = await db.query.issues.findFirst({ where: and(eq(issues.id, issueId), eq(issues.orgId, user.org.id)) });
  if (!issue || issue.deletedAt) throw new Error("Issue not found");
  return { user, issue };
}
async function ownedLine(id: string) {
  const user = await requirePermission(PERM);
  const line = await db.query.budgetLines.findFirst({ where: and(eq(budgetLines.id, id), eq(budgetLines.orgId, user.org.id)) });
  if (!line) throw new Error("Budget line not found");
  return { user, line };
}
async function ownedOrder(id: string) {
  const user = await requirePermission(PERM);
  const order = await db.query.printOrders.findFirst({ where: and(eq(printOrders.id, id), eq(printOrders.orgId, user.org.id)) });
  if (!order) throw new Error("Print order not found");
  return { user, order };
}
const refresh = (issueId: string) => revalidatePath(`/issues/${issueId}/budget`);

const money = z.number().int().min(0).max(100_000_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const istNoon = (d: string) => new Date(`${d}T12:00:00+05:30`);

export async function addLine(issueId: string, kind: "expense" | "income", category?: string) {
  const { user, issue } = await ownedIssue(issueId);
  const k = z.enum(["expense", "income"]).parse(kind);
  const cats: readonly string[] = k === "expense" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  const c = category && cats.includes(category) ? category : cats[0];
  await db.insert(budgetLines).values({ orgId: user.org.id, issueId: issue.id, kind: k, category: c });
  refresh(issue.id);
}

/** Adds the usual cost lines an issue needs, skipping any already there. */
export async function addUsualLines(issueId: string) {
  const { user, issue } = await ownedIssue(issueId);
  const have = await db.query.budgetLines.findMany({ where: eq(budgetLines.issueId, issue.id) });
  const missing = USUAL_EXPENSES.filter((u) => !have.some((h) => h.category === u.category));
  if (missing.length) await db.insert(budgetLines).values(missing.map((m) => ({ orgId: user.org.id, issueId: issue.id, kind: "expense" as const, ...m })));
  refresh(issue.id);
  return missing.length;
}

const linePatch = z.object({
  category: z.string().trim().min(1).max(60).optional(),
  description: z.string().trim().max(200).optional(),
  vendor: z.string().trim().max(120).nullable().optional(),
  plannedInr: money.optional(),
  actualInr: money.nullable().optional(),
});

export async function updateLine(id: string, patch: z.infer<typeof linePatch>) {
  const { line } = await ownedLine(id);
  const v = linePatch.parse(patch);
  await db.update(budgetLines).set({ ...v, vendor: v.vendor === "" ? null : v.vendor }).where(eq(budgetLines.id, line.id));
  refresh(line.issueId);
}

/** Records that a cost was paid (or income received). Pass null to undo. */
export async function setLinePaid(id: string, paid: { date: string; method: string; ref: string } | null) {
  const { line } = await ownedLine(id);
  if (!paid) {
    await db.update(budgetLines).set({ paidAt: null, paymentMethod: null, paymentRef: null }).where(eq(budgetLines.id, line.id));
  } else {
    await db
      .update(budgetLines)
      .set({ paidAt: istNoon(day.parse(paid.date)), paymentMethod: z.enum(PAYMENT_METHODS).parse(paid.method), paymentRef: z.string().trim().max(80).parse(paid.ref) || null })
      .where(eq(budgetLines.id, line.id));
  }
  refresh(line.issueId);
}

export async function deleteLine(id: string) {
  const { line } = await ownedLine(id);
  await db.delete(budgetLines).where(eq(budgetLines.id, line.id));
  refresh(line.issueId);
}

const specs = z.object({
  size: z.string().trim().max(60).optional(),
  coverPaper: z.string().trim().max(60).optional(),
  innerPaper: z.string().trim().max(60).optional(),
  colour: z.string().trim().max(60).optional(),
  finish: z.string().trim().max(60).optional(),
  binding: z.string().trim().max(60).optional(),
});
const orderInput = z.object({
  printer: z.string().trim().min(1, "Name the printing press").max(120),
  contactName: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(20).optional(),
  copies: z.number().int().min(0).max(1_000_000),
  specs,
  quoteInr: money.nullable(),
  finalInr: money.nullable(),
  dueOn: day.nullable(),
  deliveredCopies: z.number().int().min(0).max(1_000_000).nullable(),
  notes: z.string().trim().max(1000).optional(),
});

export async function createPrintOrder(issueId: string, input: z.infer<typeof orderInput>) {
  const { user, issue } = await ownedIssue(issueId);
  const v = orderInput.parse(input);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const [row] = await db
    .insert(printOrders)
    .values({
      orgId: user.org.id,
      issueId: issue.id,
      ...v,
      contactName: v.contactName || null,
      phone: v.phone || null,
      notes: v.notes || null,
      status: v.quoteInr ? "quote_received" : "quote_requested",
      steps: v.quoteInr ? { quote_requested: today, quote_received: today } : { quote_requested: today },
    })
    .returning();
  refresh(issue.id);
  return row.id;
}

export async function updatePrintOrder(id: string, input: z.infer<typeof orderInput>) {
  const { order } = await ownedOrder(id);
  const v = orderInput.parse(input);
  await db
    .update(printOrders)
    .set({ ...v, contactName: v.contactName || null, phone: v.phone || null, notes: v.notes || null })
    .where(eq(printOrders.id, order.id));
  refresh(order.issueId);
}

/** Moves a print order to a step (forward or back), recording the date it happened. */
export async function setPrintStep(id: string, step: string, date: string) {
  const { order } = await ownedOrder(id);
  const s = z.enum(["cancelled", ...PRINT_STEPS.map((p) => p.key)] as [string, ...string[]]).parse(step);
  const d = day.parse(date);
  const idx = PRINT_STEPS.findIndex((p) => p.key === s);
  // Going back clears the dates of the later steps.
  const steps = Object.fromEntries(Object.entries(order.steps).filter(([k]) => s === "cancelled" || PRINT_STEPS.findIndex((p) => p.key === k) <= idx));
  if (s !== "cancelled") steps[s] = d;
  await db.update(printOrders).set({ status: s, steps }).where(eq(printOrders.id, order.id));
  refresh(order.issueId);
}

export async function setPrintPaid(id: string, date: string | null) {
  const { order } = await ownedOrder(id);
  await db.update(printOrders).set({ paidAt: date ? istNoon(day.parse(date)) : null }).where(eq(printOrders.id, order.id));
  refresh(order.issueId);
}

export async function deletePrintOrder(id: string) {
  const { order } = await ownedOrder(id);
  await db.delete(printOrders).where(eq(printOrders.id, order.id));
  refresh(order.issueId);
}
