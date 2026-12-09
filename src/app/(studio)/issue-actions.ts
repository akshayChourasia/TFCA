"use server";

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, asc, eq, isNotNull, lt } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { loadIssue } from "@/lib/issue-data";
import { logActivity } from "@/lib/activity";
import { ISSUE_STATUSES, TRASH_DAYS } from "@/lib/issue-state";
import { exportIssuePdf, type PreflightIssue } from "@/lib/pdf";
import { renderOrigin } from "@/lib/render-token";
import { can, type Permission } from "@/lib/roles";
import { privateDir } from "@/lib/uploads";

const { issues, pages, rateCard } = schema;

async function ownedIssue(issueId: string, permission: Permission) {
  const user = await requirePermission(permission);
  const issue = await db.query.issues.findFirst({ where: and(eq(issues.id, issueId), eq(issues.orgId, user.org.id)) });
  if (!issue) throw new Error("Issue not found");
  return { user, issue };
}

function refresh(issueId?: string) {
  revalidatePath("/issues");
  if (issueId) revalidatePath(`/issues/${issueId}`, "layout");
}

export async function setIssueStatus(issueId: string, status: string) {
  const { user, issue } = await ownedIssue(issueId, "issues.manage");
  const s = z.enum(ISSUE_STATUSES as [string, ...string[]]).parse(status) as (typeof ISSUE_STATUSES)[number];
  await db.update(issues).set({ status: s }).where(eq(issues.id, issue.id));
  await logActivity(user, { kind: "issue.status", summary: `${issue.title} ${issue.year}: status set to ${s.replace("_", " ")}`, entityType: "issue", entityId: issue.id, issueId: issue.id });
  refresh(issue.id);
}

export async function archiveIssue(issueId: string, archived: boolean) {
  const { user, issue } = await ownedIssue(issueId, "issues.manage");
  if (issue.deletedAt) throw new Error("Restore the issue from the trash first.");
  await db.update(issues).set({ archivedAt: archived ? new Date() : null }).where(eq(issues.id, issue.id));
  await logActivity(user, { kind: "issue.archive", summary: `${issue.title} ${issue.year} ${archived ? "archived" : "moved back to active issues"}`, entityType: "issue", entityId: issue.id, issueId: issue.id });
  refresh(issue.id);
}

/** Moves an issue to the trash. The admin types the issue's year to confirm. */
export async function trashIssue(issueId: string, confirmYear: string) {
  const { user, issue } = await ownedIssue(issueId, "team.manage");
  if (confirmYear.trim() !== String(issue.year)) throw new Error(`Type ${issue.year} to confirm.`);
  await db.update(issues).set({ deletedAt: new Date() }).where(eq(issues.id, issue.id));
  await logActivity(user, { kind: "issue.trash", summary: `${issue.title} ${issue.year} moved to the trash`, entityType: "issue", entityId: issue.id, issueId: issue.id });
  refresh(issue.id);
}

export async function restoreIssue(issueId: string) {
  const { user, issue } = await ownedIssue(issueId, "team.manage");
  await db.update(issues).set({ deletedAt: null }).where(eq(issues.id, issue.id));
  await logActivity(user, { kind: "issue.restore", summary: `${issue.title} ${issue.year} restored from the trash`, entityType: "issue", entityId: issue.id, issueId: issue.id });
  refresh(issue.id);
}

/** Removes a trashed issue for good (pages, bookings and invoices go with it). */
export async function purgeIssue(issueId: string, confirmYear: string) {
  const { issue } = await ownedIssue(issueId, "team.manage");
  if (!issue.deletedAt) throw new Error("Move the issue to the trash first.");
  if (confirmYear.trim() !== String(issue.year)) throw new Error(`Type ${issue.year} to confirm.`);
  await db.delete(issues).where(eq(issues.id, issue.id));
  refresh();
}

/** Removes issues that have been in the trash for more than 30 days. */
export async function purgeExpiredTrash(orgId: string) {
  const cutoff = new Date(Date.now() - TRASH_DAYS * 86_400_000);
  await db.delete(issues).where(and(eq(issues.orgId, orgId), isNotNull(issues.deletedAt), lt(issues.deletedAt, cutoff)));
}

/** Pages whose content is built from the township's data, so it carries over as is. */
const STRUCTURAL = new Set(["cover", "contents", "team", "directory"]);

/**
 * Starts a new year from an existing issue: same page plan, sections and
 * templates, and the same rate card. Story, article and photo pages start
 * empty; ad pages start with empty slots.
 */
export async function cloneIssue(issueId: string, input: { year: number; title?: string; editionLabel?: string }) {
  const { user, issue } = await ownedIssue(issueId, "issues.manage");
  const v = z
    .object({ year: z.number().int().min(2000).max(2100), title: z.string().trim().optional(), editionLabel: z.string().trim().optional() })
    .parse(input);
  const sourcePages = await db.query.pages.findMany({ where: eq(pages.issueId, issue.id), orderBy: asc(pages.position) });
  const rates = await db.query.rateCard.findMany({ where: eq(rateCard.issueId, issue.id) });
  // Last year's costs become this year's plan (what was actually spent, if known); nothing is marked paid.
  const budget = await db.query.budgetLines.findMany({ where: eq(schema.budgetLines.issueId, issue.id) });
  // The same schedule, moved on by the years between the issues; nothing is marked done.
  const dates = await db.query.deadlines.findMany({ where: eq(schema.deadlines.issueId, issue.id) });

  const newId = await db.transaction(async (tx) => {
    const [copy] = await tx
      .insert(issues)
      .values({
        orgId: user.org.id,
        title: v.title || issue.title,
        year: v.year,
        editionLabel: v.editionLabel || null,
        status: "planning",
        trimWidthMm: issue.trimWidthMm,
        trimHeightMm: issue.trimHeightMm,
        bleedMm: issue.bleedMm,
      })
      .returning();
    if (sourcePages.length) {
      await tx.insert(pages).values(
        sourcePages.map((p, i) => {
          const data: Record<string, unknown> = STRUCTURAL.has(p.templateKey) ? { ...p.data } : {};
          if (p.templateKey === "ads" && typeof p.data.layout === "string") data.layout = p.data.layout;
          delete data.__freeBase;
          return {
            orgId: user.org.id,
            issueId: copy.id,
            position: i,
            templateKey: p.templateKey,
            section: p.section,
            mode: "template" as const,
            data,
            status: "draft" as const,
          };
        }),
      );
    }
    if (rates.length) {
      await tx.insert(rateCard).values(rates.map((r) => ({ orgId: user.org.id, issueId: copy.id, slot: r.slot, priceInr: r.priceInr })));
    }
    if (budget.length) {
      await tx.insert(schema.budgetLines).values(
        budget.map((l) => ({
          orgId: user.org.id,
          issueId: copy.id,
          kind: l.kind,
          category: l.category,
          description: l.description,
          vendor: l.vendor,
          plannedInr: l.actualInr ?? l.plannedInr,
        })),
      );
    }
    if (dates.length) {
      const shift = (iso: string) => `${Number(iso.slice(0, 4)) + (v.year - issue.year)}${iso.slice(4)}`.replace(/-02-29$/, "-02-28");
      await tx.insert(schema.deadlines).values(
        dates.map((d) => ({ orgId: d.orgId, issueId: copy.id, title: d.title, kind: d.kind, dueOn: shift(d.dueOn), ownerId: d.ownerId, notes: d.notes })),
      );
    }
    return copy.id;
  });
  await logActivity(user, { kind: "issue.clone", summary: `${v.year} issue started from ${issue.title} ${issue.year}`, entityType: "issue", entityId: newId, issueId: newId });
  refresh();
  return newId;
}

async function originFromRequest() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return renderOrigin(`${proto}://${host}`);
}

export type LockResult = { ok: true } | { ok: false; preflight: PreflightIssue[] };

/**
 * Freezes an issue after it goes to the printer. The print PDF is generated
 * once more and kept, so the printed edition can always be downloaded exactly
 * as it was sent. Blocking preflight problems stop the lock unless the person
 * may override them and chooses to.
 */
export async function lockIssue(issueId: string, force = false): Promise<LockResult> {
  const { user, issue } = await ownedIssue(issueId, "pages.lock");
  if (issue.deletedAt) throw new Error("Restore the issue from the trash first.");
  if (issue.lockedAt) return { ok: true };
  const loaded = await loadIssue(user.org.id, issue.id);
  if (!loaded) throw new Error("Issue not found");
  const result = await exportIssuePdf({
    origin: await originFromRequest(),
    loaded,
    mode: "print",
    force: force && can(user.role, "export.override"),
  });
  if (!result.ok) return { ok: false, preflight: result.preflight };

  const dir = path.join(privateDir(), user.org.id, "printed");
  await mkdir(dir, { recursive: true });
  const file = `${issue.year}-${issue.id.slice(0, 8)}-${Date.now()}.pdf`;
  await writeFile(path.join(dir, file), result.pdf);
  await db
    .update(issues)
    .set({ lockedAt: new Date(), lockedById: user.id, printedPdf: file, status: issue.status === "published" ? "published" : "final" })
    .where(eq(issues.id, issue.id));
  await logActivity(user, { kind: "issue.lock", summary: `${issue.title} ${issue.year} locked after printing`, entityType: "issue", entityId: issue.id, issueId: issue.id });
  refresh(issue.id);
  return { ok: true };
}

/** Unlocks a printed issue. The kept print PDF stays available until the next lock. */
export async function unlockIssue(issueId: string) {
  const { user, issue } = await ownedIssue(issueId, "pages.lock");
  await db.update(issues).set({ lockedAt: null, lockedById: null }).where(eq(issues.id, issue.id));
  await logActivity(user, { kind: "issue.unlock", summary: `${issue.title} ${issue.year} unlocked`, entityType: "issue", entityId: issue.id, issueId: issue.id });
  refresh(issue.id);
}
