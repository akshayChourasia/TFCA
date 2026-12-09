"use server";

import { and, asc, eq, gt, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { can, type Permission } from "@/lib/roles";
import { TEMPLATES, templateByKey } from "@/templates";
import { assertEditable } from "@/lib/issue-state";
import { FILLERS } from "@/lib/flatplan";
import { boxSchema } from "@/lib/box-schema";
import { logActivity, pageSnapshot } from "@/lib/activity";
import { planPageOf, plansFor, type PlanPage } from "@/lib/issue-plans";

const { issues, pages } = schema;

/** Reads a page and checks it belongs to the current organisation. */
async function ownedPage(pageId: string, permission: Permission) {
  const user = await requirePermission(permission);
  const org = user.org;
  const page = await db.query.pages.findFirst({ where: and(eq(pages.id, pageId), eq(pages.orgId, org.id)) });
  if (!page) throw new Error("Page not found");
  const issue = await db.query.issues.findFirst({ where: eq(issues.id, page.issueId) });
  if (!issue) throw new Error("Issue not found");
  assertEditable(issue);
  return { org, page, user };
}

const pageLabel = (p: { templateKey: string; data: Record<string, unknown>; position: number }) => {
  const tpl = templateByKey(p.templateKey);
  return `Page ${p.position + 1} (${tpl.titleOf({ ...tpl.defaults, ...p.data })})`;
};

/** Rewrites positions 0..n-1 in the current order. */
async function renumber(issueId: string) {
  const rows = await db.query.pages.findMany({ where: eq(pages.issueId, issueId), orderBy: asc(pages.position) });
  await db.transaction(async (tx) => {
    for (const [i, r] of rows.entries()) {
      if (r.position !== i) await tx.update(pages).set({ position: i }).where(eq(pages.id, r.id));
    }
  });
}

export async function createIssue(formData: FormData) {
  const user = await requirePermission("issues.manage");
  const org = user.org;
  const input = z
    .object({
      title: z.string().min(1),
      year: z.coerce.number().int().min(2000).max(2100),
      editionLabel: z.string().optional(),
      plan: z.string().optional(),
    })
    .parse(Object.fromEntries(formData));

  // The page plan: a built-in issue template, one saved from an earlier issue, or the 4-page starter.
  let plan: PlanPage[] = ["cover", "contents", "team", "story"].map((templateKey) => ({ templateKey, section: null, data: {} }));
  let from = "";
  if (input.plan?.startsWith("saved:")) {
    const saved = await db.query.issueTemplates.findFirst({
      where: and(eq(schema.issueTemplates.id, input.plan.slice(6)), eq(schema.issueTemplates.orgId, org.id)),
    });
    if (!saved) throw new Error("That issue template no longer exists");
    plan = saved.pages;
    from = saved.name;
  } else if (input.plan) {
    const builtIn = plansFor(org.slug).find((p) => p.key === input.plan);
    if (!builtIn) throw new Error("Unknown issue template");
    plan = builtIn.pages;
    from = builtIn.name;
  }

  const issue = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(issues)
      .values({ orgId: org.id, title: input.title, year: input.year, editionLabel: input.editionLabel || null })
      .returning();
    await tx.insert(pages).values(
      plan
        .filter((p) => TEMPLATES.some((t) => t.key === p.templateKey))
        .map((p, i) => ({
          orgId: org.id,
          issueId: row.id,
          position: i,
          templateKey: p.templateKey,
          section: p.section,
          data: structuredClone(p.data),
          status: "draft" as const,
        })),
    );
    return row;
  });
  await logActivity(user, {
    kind: "issue.create",
    summary: `${input.title} ${input.year} created${from ? ` from ${from}` : ""}`,
    entityType: "issue",
    entityId: issue.id,
    issueId: issue.id,
  });
  redirect(`/issues/${issue.id}`);
}

/** Saves an issue's page plan (designs, sections, headlines, ad layouts; no text or photos) as an issue template. */
export async function saveIssueTemplate(issueId: string, name: string) {
  const user = await requirePermission("issues.manage");
  const n = z.string().trim().min(1, "Give the template a name").max(120).parse(name);
  const issue = await db.query.issues.findFirst({ where: and(eq(issues.id, issueId), eq(issues.orgId, user.org.id)) });
  if (!issue) throw new Error("Issue not found");
  const rows = await db.query.pages.findMany({ where: eq(pages.issueId, issue.id), orderBy: asc(pages.position) });
  if (!rows.length) throw new Error("This issue has no pages to save");
  const [tpl] = await db
    .insert(schema.issueTemplates)
    .values({
      orgId: user.org.id,
      name: n,
      description: `${rows.length} pages, from ${issue.title} ${issue.year}`,
      pages: rows.map(planPageOf),
      sourceIssueId: issue.id,
      createdById: user.id,
    })
    .returning();
  await logActivity(user, { kind: "issue.template", summary: `Issue template "${n}" saved from ${issue.title} ${issue.year}`, entityType: "issue", entityId: issue.id, issueId: issue.id });
  revalidatePath("/issues");
  return tpl.id;
}

export async function deleteIssueTemplate(id: string) {
  const user = await requirePermission("issues.manage");
  await db.delete(schema.issueTemplates).where(and(eq(schema.issueTemplates.id, id), eq(schema.issueTemplates.orgId, user.org.id)));
  revalidatePath("/issues");
}

export async function addPage(issueId: string, templateKey: string, afterPosition: number | null) {
  const user = await requirePermission("issues.manage");
  const org = user.org;
  if (!TEMPLATES.some((t) => t.key === templateKey)) throw new Error("Unknown template");
  const issue = await db.query.issues.findFirst({ where: and(eq(issues.id, issueId), eq(issues.orgId, org.id)) });
  if (!issue) throw new Error("Issue not found");
  assertEditable(issue);

  let position: number;
  if (afterPosition === null) {
    const [{ max }] = await db
      .select({ max: sql<number>`coalesce(max(${pages.position}), -1)` })
      .from(pages)
      .where(eq(pages.issueId, issueId));
    position = Number(max) + 1;
  } else {
    position = afterPosition + 1;
    await db
      .update(pages)
      .set({ position: sql`${pages.position} + 1` })
      .where(and(eq(pages.issueId, issueId), gt(pages.position, afterPosition)));
  }
  const [page] = await db
    .insert(pages)
    .values({ orgId: org.id, issueId, position, templateKey, data: {}, status: "draft" })
    .returning();
  await logActivity(user, { kind: "page.add", summary: `Added a ${templateByKey(templateKey).name} page at page ${position + 1}`, entityType: "page", entityId: page.id, issueId });
  revalidatePath(`/issues/${issueId}`);
  return page.id;
}

export async function movePage(pageId: string, direction: -1 | 1) {
  const { page, user } = await ownedPage(pageId, "issues.manage");
  const neighbour = await db.query.pages.findFirst({
    where: and(eq(pages.issueId, page.issueId), eq(pages.position, page.position + direction)),
  });
  if (!neighbour) return;
  await db.transaction(async (tx) => {
    await tx.update(pages).set({ position: neighbour.position }).where(eq(pages.id, page.id));
    await tx.update(pages).set({ position: page.position }).where(eq(pages.id, neighbour.id));
  });
  await logActivity(user, { kind: "page.move", summary: `${pageLabel(page)} moved to page ${neighbour.position + 1}`, entityType: "page", entityId: page.id, issueId: page.issueId });
  revalidatePath(`/issues/${page.issueId}`);
}

export async function deletePage(pageId: string) {
  const { page, user } = await ownedPage(pageId, "issues.manage");
  await db.delete(pages).where(eq(pages.id, page.id));
  await logActivity(user, { kind: "page.delete", summary: `${pageLabel(page)} deleted`, entityType: "page", entityId: page.id, issueId: page.issueId, snapshot: pageSnapshot(page) });
  await renumber(page.issueId);
  revalidatePath(`/issues/${page.issueId}`);
}

const saveSchema = z.object({
  data: z.record(z.string(), z.unknown()),
  section: z.string().nullable(),
  templateKey: z.string(),
  status: z.enum(["empty", "draft", "proofreading", "approved", "locked"]),
});

export async function savePage(pageId: string, input: z.infer<typeof saveSchema>) {
  const { page, user } = await ownedPage(pageId, "pages.edit");
  const parsed = saveSchema.parse(input);
  const statusChanged = parsed.status !== page.status;
  if (statusChanged) {
    if ((parsed.status === "locked" || page.status === "locked") && !can(user.role, "pages.lock")) {
      throw new Error("Only the chief editor or an admin can lock or unlock a page.");
    }
    if (parsed.status === "approved" && !can(user.role, "pages.approve")) {
      throw new Error("Your role cannot approve pages. Send it to proofreading instead.");
    }
  }
  if (page.status === "locked") {
    // A locked page keeps its content; only its status can change (to unlock it).
    if (!statusChanged) throw new Error("Page is locked. Unlock it to edit.");
    await db.update(pages).set({ status: parsed.status, updatedAt: new Date() }).where(eq(pages.id, page.id));
    await logActivity(user, { kind: "page.status", summary: `${pageLabel(page)} unlocked (now ${parsed.status})`, entityType: "page", entityId: page.id, issueId: page.issueId });
    revalidatePath(`/issues/${page.issueId}`);
    revalidatePath(`/issues/${page.issueId}/pages/${page.id}`);
    return;
  }
  templateByKey(parsed.templateKey); // validates key exists (falls back otherwise)
  await db
    .update(pages)
    .set({
      data: parsed.data,
      section: parsed.section,
      templateKey: parsed.templateKey,
      status: parsed.status,
      updatedAt: new Date(),
    })
    .where(eq(pages.id, page.id));
  const contentChanged =
    JSON.stringify(parsed.data) !== JSON.stringify(page.data) || parsed.section !== page.section || parsed.templateKey !== page.templateKey;
  if (contentChanged)
    await logActivity(user, { kind: "page.edit", summary: `${pageLabel({ ...page, ...parsed })} edited`, entityType: "page", entityId: page.id, issueId: page.issueId, snapshot: pageSnapshot(page), merge: true });
  if (statusChanged)
    await logActivity(user, { kind: "page.status", summary: `${pageLabel({ ...page, ...parsed })} marked ${parsed.status}`, entityType: "page", entityId: page.id, issueId: page.issueId });
  revalidatePath(`/issues/${page.issueId}`);
  revalidatePath(`/issues/${page.issueId}/pages/${page.id}`);
}

// ---------- Free mode ----------



/** Switches a page to free drag-and-drop editing. */
export async function unlockPage(pageId: string, base: "template" | "blank") {
  const { page, user } = await ownedPage(pageId, "pages.edit");
  if (page.status === "locked") throw new Error("Page is locked.");
  await db
    .update(pages)
    .set({ mode: "free", boxes: page.boxes ?? [], data: { ...page.data, __freeBase: base }, updatedAt: new Date() })
    .where(eq(pages.id, page.id));
  await logActivity(user, { kind: "page.layout", summary: `${pageLabel(page)} switched to free layout`, entityType: "page", entityId: page.id, issueId: page.issueId, snapshot: pageSnapshot(page) });
  revalidatePath(`/issues/${page.issueId}`);
  revalidatePath(`/issues/${page.issueId}/pages/${page.id}`);
}

/** Back to the plain template: free-mode boxes are removed. */
export async function resetToTemplate(pageId: string) {
  const { page, user } = await ownedPage(pageId, "pages.edit");
  if (page.status === "locked") throw new Error("Page is locked.");
  const { __freeBase: _ignored, ...data } = page.data;
  void _ignored;
  await db.update(pages).set({ mode: "template", boxes: null, data, updatedAt: new Date() }).where(eq(pages.id, page.id));
  await logActivity(user, { kind: "page.layout", summary: `${pageLabel(page)} reset to its template`, entityType: "page", entityId: page.id, issueId: page.issueId, snapshot: pageSnapshot(page) });
  revalidatePath(`/issues/${page.issueId}`);
  revalidatePath(`/issues/${page.issueId}/pages/${page.id}`);
}

export async function saveFreeBoxes(pageId: string, boxes: unknown, base: "template" | "blank") {
  const { page, user } = await ownedPage(pageId, "pages.edit");
  if (page.status === "locked") throw new Error("Page is locked.");
  const parsed = z.array(boxSchema).max(200).parse(boxes);
  await db
    .update(pages)
    .set({ boxes: parsed, data: { ...page.data, __freeBase: base }, updatedAt: new Date() })
    .where(eq(pages.id, page.id));
  await logActivity(user, { kind: "page.layout", summary: `${pageLabel(page)} layout edited`, entityType: "page", entityId: page.id, issueId: page.issueId, snapshot: pageSnapshot(page), merge: true });
  revalidatePath(`/issues/${page.issueId}`);
  revalidatePath(`/issues/${page.issueId}/pages/${page.id}`);
}

// ---------- Flatplan helpers ----------

/**
 * Adds empty pages just before the back cover (or at the end when the issue
 * has fewer than 2 pages). Empty pages show up as "needs filler".
 */
export async function addBlankPages(issueId: string, count: number) {
  const org = (await requirePermission("issues.manage")).org;
  const n = z.number().int().min(1).max(16).parse(count);
  const issue = await db.query.issues.findFirst({ where: and(eq(issues.id, issueId), eq(issues.orgId, org.id)) });
  if (!issue) throw new Error("Issue not found");
  assertEditable(issue);
  const rows = await db.query.pages.findMany({ where: eq(pages.issueId, issueId), orderBy: asc(pages.position) });
  const at = rows.length >= 2 ? rows[rows.length - 1].position : rows.length;
  await db.transaction(async (tx) => {
    await tx
      .update(pages)
      .set({ position: sql`${pages.position} + ${n}` })
      .where(and(eq(pages.issueId, issueId), gt(pages.position, at - 1)));
    await tx.insert(pages).values(
      Array.from({ length: n }, (_, i) => ({
        orgId: org.id,
        issueId,
        position: at + i,
        templateKey: "article",
        section: "Filler",
        data: { title: "" },
        status: "empty" as const,
      })),
    );
  });
  await renumber(issueId);
  revalidatePath(`/issues/${issueId}`);
}

/** Turns a page into one of the ready-made filler pages. */
export async function fillPage(pageId: string, fillerKey: string) {
  const { page, user } = await ownedPage(pageId, "issues.manage");
  const f = FILLERS.find((x) => x.key === fillerKey);
  if (!f) throw new Error("Unknown filler");
  await db
    .update(pages)
    .set({ templateKey: f.templateKey, section: f.section, data: f.data, mode: "template", boxes: null, status: "draft", updatedAt: new Date() })
    .where(eq(pages.id, page.id));
  await logActivity(user, { kind: "page.edit", summary: `Page ${page.position + 1} filled with “${f.name}”`, entityType: "page", entityId: page.id, issueId: page.issueId, snapshot: pageSnapshot(page) });
  revalidatePath(`/issues/${page.issueId}`);
}
