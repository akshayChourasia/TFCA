"use server";

import { and, eq, gte, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requirePermission, requireUser } from "@/lib/auth";
import { can, type Permission } from "@/lib/roles";
import { assertEditable } from "@/lib/issue-state";
import { logActivity, pageSnapshot, type PageSnapshot } from "@/lib/activity";

const { activity, pages, issues, contentItems, members } = schema;

const PERMS: Record<string, Permission> = {
  "page.edit": "pages.edit",
  "page.layout": "pages.edit",
  "page.restore": "pages.edit",
  "page.delete": "issues.manage",
  "content.edit": "pages.edit",
  "member.delete": "members.manage",
  "brand.edit": "team.manage",
};

const asDate = (v: unknown) => (typeof v === "string" ? new Date(v) : null);

/** Puts a record back the way it was before the logged change. The restore is itself logged, so it can be undone. */
export async function restoreActivity(id: string) {
  const me = await requireUser();
  const entry = await db.query.activity.findFirst({ where: and(eq(activity.id, id), eq(activity.orgId, me.org.id)) });
  if (!entry) throw new Error("Not found");
  const perm = PERMS[entry.kind];
  if (!perm || !entry.snapshot || !entry.entityId) throw new Error("This change can't be restored.");
  if (entry.restoredAt) throw new Error("Already restored.");
  const user = await requirePermission(perm);
  const snap = entry.snapshot;

  if (entry.kind === "page.delete") {
    const s = snap as PageSnapshot;
    const issue = await db.query.issues.findFirst({ where: and(eq(issues.id, s.issueId), eq(issues.orgId, user.org.id)) });
    if (!issue) throw new Error("The issue this page was in is gone.");
    assertEditable(issue);
    if (await db.query.pages.findFirst({ where: eq(pages.id, entry.entityId) })) throw new Error("This page is already back.");
    await db.transaction(async (tx) => {
      const [{ n }] = await tx.select({ n: sql<number>`count(*)` }).from(pages).where(eq(pages.issueId, issue.id));
      const at = Math.min(s.position, Number(n));
      await tx.update(pages).set({ position: sql`${pages.position} + 1` }).where(and(eq(pages.issueId, issue.id), gte(pages.position, at)));
      await tx.insert(pages).values({
        id: entry.entityId!,
        orgId: user.org.id,
        issueId: issue.id,
        position: at,
        templateKey: s.templateKey,
        section: s.section,
        mode: s.mode,
        data: s.data,
        boxes: (s.boxes as never) ?? null,
        status: s.status === "locked" ? "draft" : (s.status as "draft"),
      });
    });
    await logActivity(user, { kind: "page.add", summary: `${entry.summary.replace(/ deleted$/, "")} brought back`, entityType: "page", entityId: entry.entityId, issueId: issue.id });
    revalidatePath(`/issues/${issue.id}`);
  } else if (entry.entityType === "page") {
    const s = snap as PageSnapshot;
    const page = await db.query.pages.findFirst({ where: and(eq(pages.id, entry.entityId), eq(pages.orgId, user.org.id)) });
    if (!page) throw new Error("This page has been deleted. Bring the page back first.");
    const issue = await db.query.issues.findFirst({ where: eq(issues.id, page.issueId) });
    if (!issue) throw new Error("Issue not found");
    assertEditable(issue);
    if (page.status === "locked") throw new Error("The page is locked. Unlock it first.");
    await db
      .update(pages)
      .set({
        templateKey: s.templateKey,
        section: s.section,
        mode: s.mode,
        data: s.data,
        boxes: (s.boxes as never) ?? null,
        customTemplateId: s.customTemplateId ?? null,
        status: s.status === "locked" ? "draft" : (s.status as "draft"),
        updatedAt: new Date(),
      })
      .where(eq(pages.id, page.id));
    await logActivity(user, {
      kind: "page.restore",
      summary: `Page ${page.position + 1} restored to the version from ${entry.createdAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}`,
      entityType: "page",
      entityId: page.id,
      issueId: page.issueId,
      snapshot: pageSnapshot(page),
    });
    revalidatePath(`/issues/${page.issueId}`);
    revalidatePath(`/issues/${page.issueId}/pages/${page.id}`);
  } else if (entry.kind === "content.edit") {
    const item = await db.query.contentItems.findFirst({ where: and(eq(contentItems.id, entry.entityId), eq(contentItems.orgId, user.org.id)) });
    if (!item) throw new Error("This entry has been deleted.");
    await db
      .update(contentItems)
      .set({ title: String(snap.title), body: String(snap.body), editedAt: new Date(), ...(item.status === "approved" ? { status: "proofreading" as const, approvedAt: null, approvedById: null } : {}) })
      .where(eq(contentItems.id, item.id));
    await logActivity(user, {
      kind: "content.edit",
      summary: `#${String(item.number).padStart(3, "0")} “${String(snap.title)}” text restored`,
      entityType: "content",
      entityId: item.id,
      issueId: item.issueId,
      snapshot: { title: item.title, body: item.body },
    });
    revalidatePath("/editorial");
  } else if (entry.kind === "brand.edit") {
    const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, user.org.id) });
    if (!org) throw new Error("Not found");
    await db
      .update(schema.organizations)
      .set({ brand: snap.brand as typeof org.brand, name: String(snap.name), shortName: String(snap.shortName) })
      .where(eq(schema.organizations.id, org.id));
    await logActivity(user, {
      kind: "brand.edit",
      summary: "Brand kit restored to an earlier look",
      entityType: "org",
      entityId: org.id,
      snapshot: { brand: org.brand, name: org.name, shortName: org.shortName },
    });
    revalidatePath("/", "layout");
  } else if (entry.kind === "member.delete") {
    if (await db.query.members.findFirst({ where: eq(members.id, entry.entityId) })) throw new Error("This member is already back.");
    const m = snap as Record<string, unknown>;
    const str = (k: string) => (typeof m[k] === "string" ? (m[k] as string) : null);
    await db.insert(members).values({
      id: entry.entityId,
      orgId: user.org.id,
      name: String(m.name),
      nameHi: str("nameHi"),
      unit: str("unit"),
      sector: str("sector"),
      phone: str("phone"),
      household: str("household"),
      email: str("email"),
      profession: str("profession"),
      emergencyName: str("emergencyName"),
      emergencyPhone: str("emergencyPhone"),
      notes: str("notes"),
      showInDirectory: m.showInDirectory === true,
      consentAt: asDate(m.consentAt),
      consentSource: str("consentSource") as "team" | null,
      selfUpdatedAt: asDate(m.selfUpdatedAt),
    });
    revalidatePath("/members");
  }

  await db.update(activity).set({ restoredAt: new Date(), restoredByName: user.name }).where(eq(activity.id, entry.id));
  revalidatePath("/activity");
}

/** Who can restore what, for the activity screen. */
export async function restorableKinds() {
  const me = await requireUser();
  return Object.entries(PERMS)
    .filter(([, p]) => can(me.role, p))
    .map(([k]) => k);
}
