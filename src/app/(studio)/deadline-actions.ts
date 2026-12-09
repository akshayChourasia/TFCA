"use server";

import { and, asc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { USUAL_SCHEDULE, addDays, DEADLINE_KINDS } from "@/lib/deadlines";
import { logActivity } from "@/lib/activity";

const { deadlines, issues } = schema;
const PERM = "issues.manage" as const;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");

async function ownedIssue(issueId: string) {
  const user = await requirePermission(PERM);
  const issue = await db.query.issues.findFirst({ where: and(eq(issues.id, issueId), eq(issues.orgId, user.org.id)) });
  if (!issue) throw new Error("Issue not found");
  return { user, issue };
}
async function ownedDeadline(id: string) {
  const user = await requirePermission(PERM);
  const d = await db.query.deadlines.findFirst({ where: and(eq(deadlines.id, id), eq(deadlines.orgId, user.org.id)) });
  if (!d) throw new Error("Deadline not found");
  return { user, d };
}
const refresh = (issueId: string) => {
  revalidatePath(`/issues/${issueId}/schedule`);
  revalidatePath("/", "layout");
};

async function checkOwner(orgId: string, ownerId: string | null | undefined) {
  if (!ownerId) return null;
  const u = await db.query.teamUsers.findFirst({ where: and(eq(schema.teamUsers.id, ownerId), eq(schema.teamUsers.orgId, orgId)) });
  if (!u) throw new Error("Team member not found");
  return u.id;
}

/** Adds the usual schedule counted back from the delivery date. Steps already on the schedule are skipped. */
export async function addUsualSchedule(issueId: string, deliveryOn: string) {
  const { user, issue } = await ownedIssue(issueId);
  const day = isoDate.parse(deliveryOn);
  const [existing, team] = await Promise.all([
    db.query.deadlines.findMany({ where: eq(deadlines.issueId, issue.id) }),
    db.query.teamUsers.findMany({ where: and(eq(schema.teamUsers.orgId, user.org.id), eq(schema.teamUsers.active, true)), orderBy: asc(schema.teamUsers.createdAt) }),
  ]);
  const rows = USUAL_SCHEDULE.filter((s) => !existing.some((e) => e.kind === s.kind)).map((s) => ({
    orgId: user.org.id,
    issueId: issue.id,
    kind: s.kind,
    title: s.title,
    dueOn: addDays(day, -s.daysBefore),
    ownerId: team.find((t) => t.role === s.owner)?.id ?? null,
  }));
  if (rows.length) await db.insert(deadlines).values(rows);
  await logActivity(user, { kind: "deadline.plan", summary: `Schedule for ${issue.title} ${issue.year} set from delivery on ${day}`, entityType: "issue", entityId: issue.id, issueId: issue.id });
  refresh(issue.id);
  return rows.length;
}

const input = z.object({
  title: z.string().trim().min(2, "Name the deadline").max(160),
  kind: z.enum(Object.keys(DEADLINE_KINDS) as [keyof typeof DEADLINE_KINDS, ...(keyof typeof DEADLINE_KINDS)[]]),
  dueOn: isoDate,
  ownerId: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(500).optional(),
});

export async function addDeadline(issueId: string, v: z.input<typeof input>) {
  const { user, issue } = await ownedIssue(issueId);
  const p = input.parse(v);
  await db.insert(deadlines).values({ ...p, notes: p.notes || null, ownerId: await checkOwner(user.org.id, p.ownerId), orgId: user.org.id, issueId: issue.id });
  refresh(issue.id);
}

export async function updateDeadline(id: string, v: Partial<z.input<typeof input>>) {
  const { user, d } = await ownedDeadline(id);
  const p = input.partial().parse(v);
  await db
    .update(deadlines)
    .set({ ...p, ...(p.ownerId !== undefined ? { ownerId: await checkOwner(user.org.id, p.ownerId) } : {}), ...(p.notes !== undefined ? { notes: p.notes || null } : {}) })
    .where(eq(deadlines.id, d.id));
  refresh(d.issueId);
}

export async function setDeadlineDone(id: string, done: boolean) {
  const { user, d } = await ownedDeadline(id);
  await db.update(deadlines).set({ doneAt: done ? new Date() : null, doneByName: done ? user.name : null }).where(eq(deadlines.id, d.id));
  if (done) await logActivity(user, { kind: "deadline.done", summary: `“${d.title}” marked done`, entityType: "deadline", entityId: d.id, issueId: d.issueId });
  refresh(d.issueId);
}

/** Notes that a reminder was sent (the WhatsApp message itself goes from the team member's phone for now). */
export async function markReminded(id: string) {
  const { d } = await ownedDeadline(id);
  await db.update(deadlines).set({ remindedAt: new Date() }).where(eq(deadlines.id, d.id));
  refresh(d.issueId);
}

export async function deleteDeadline(id: string) {
  const { d } = await ownedDeadline(id);
  await db.delete(deadlines).where(eq(deadlines.id, d.id));
  refresh(d.issueId);
}
