"use server";

import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { assertEditable } from "@/lib/issue-state";
import { boxSchema } from "@/lib/box-schema";
import { contentFromPage, fillSlots, starterLayout } from "@/lib/slots";
import { TEMPLATES } from "@/templates";

const { customTemplates, pages, issues } = schema;

const PERM = "issues.manage" as const;

async function ownedTemplate(id: string) {
  const user = await requirePermission(PERM);
  const tpl = await db.query.customTemplates.findFirst({ where: and(eq(customTemplates.id, id), eq(customTemplates.orgId, user.org.id)) });
  if (!tpl) throw new Error("Template not found");
  return { user, tpl };
}

const refresh = (id?: string) => {
  revalidatePath("/templates");
  if (id) revalidatePath(`/templates/${id}`);
};

const nameSchema = z.string().trim().min(1, "Give the template a name").max(80);
const baseKeySchema = z.string().refine((k) => TEMPLATES.some((t) => t.key === k), "Unknown template");

/**
 * A new layout template: the standard slot layout, a blank page, or drawn
 * over one of the built-in designs ("over").
 */
export async function createTemplate(input: { name: string; section?: string; start: "starter" | "blank" | "over"; baseKey?: string }) {
  const user = await requirePermission(PERM);
  const v = z
    .object({ name: nameSchema, section: z.string().trim().max(40).optional(), start: z.enum(["starter", "blank", "over"]), baseKey: baseKeySchema.optional() })
    .parse(input);
  const [row] = await db
    .insert(customTemplates)
    .values({
      orgId: user.org.id,
      name: v.name,
      section: v.section || null,
      kind: "layout",
      baseKey: v.start === "over" && v.baseKey ? v.baseKey : "article",
      boxes: v.start === "starter" ? starterLayout() : [],
      freeBase: v.start === "over" ? "template" : "blank",
      createdById: user.id,
    })
    .returning();
  refresh();
  return row.id;
}

/**
 * Saves a page as a template. A free-layout page becomes a layout template
 * (its boxes); a template page becomes a preset (its template and fields).
 */
export async function saveAsTemplate(pageId: string, input: { name: string; description?: string }) {
  const user = await requirePermission(PERM);
  const v = z.object({ name: nameSchema, description: z.string().trim().max(300).optional() }).parse(input);
  const page = await db.query.pages.findFirst({ where: and(eq(pages.id, pageId), eq(pages.orgId, user.org.id)) });
  if (!page) throw new Error("Page not found");
  const { __freeBase, ...data } = page.data;
  const free = page.mode === "free";
  const [row] = await db
    .insert(customTemplates)
    .values({
      orgId: user.org.id,
      name: v.name,
      description: v.description ?? "",
      section: page.section,
      kind: free ? "layout" : "preset",
      baseKey: page.templateKey,
      data: free ? {} : data,
      boxes: free ? page.boxes ?? [] : [],
      freeBase: __freeBase === "template" ? "template" : "blank",
      createdById: user.id,
    })
    .returning();
  refresh();
  return row.id;
}

export async function updateTemplate(
  id: string,
  input: { name: string; description: string; section: string; boxes: unknown; freeBase: "template" | "blank"; baseKey: string },
) {
  const { tpl } = await ownedTemplate(id);
  const v = z
    .object({
      name: nameSchema,
      description: z.string().trim().max(300),
      section: z.string().trim().max(40),
      boxes: z.array(boxSchema).max(200),
      freeBase: z.enum(["template", "blank"]),
      baseKey: baseKeySchema,
    })
    .parse(input);
  await db
    .update(customTemplates)
    .set({
      name: v.name,
      description: v.description,
      section: v.section || null,
      baseKey: v.baseKey,
      ...(tpl.kind === "layout" ? { boxes: v.boxes, freeBase: v.freeBase } : {}),
      updatedAt: new Date(),
    })
    .where(eq(customTemplates.id, tpl.id));
  refresh(tpl.id);
}

export async function duplicateTemplate(id: string) {
  const { user, tpl } = await ownedTemplate(id);
  const { id: _id, createdAt: _c, updatedAt: _u, archivedAt: _a, ...rest } = tpl;
  void [_id, _c, _u, _a];
  const [row] = await db
    .insert(customTemplates)
    .values({ ...rest, name: `${tpl.name} (copy)`.slice(0, 80), createdById: user.id })
    .returning();
  refresh();
  return row.id;
}

export async function archiveTemplate(id: string, archived: boolean) {
  const { tpl } = await ownedTemplate(id);
  await db.update(customTemplates).set({ archivedAt: archived ? new Date() : null }).where(eq(customTemplates.id, tpl.id));
  refresh(tpl.id);
}

/** Deletes a template. Pages made from it keep their layout. */
export async function deleteTemplate(id: string, confirmName: string) {
  const { tpl } = await ownedTemplate(id);
  if (confirmName.trim() !== tpl.name) throw new Error("Type the template's name to delete it");
  await db.delete(customTemplates).where(eq(customTemplates.id, tpl.id));
  refresh();
}

type Tpl = typeof customTemplates.$inferSelect;
type PageRow = typeof pages.$inferSelect;

/** The new values for a page laid out from a template, keeping the page's own content. */
function layoutFor(tpl: Tpl, page: Pick<PageRow, "templateKey" | "data" | "section">) {
  const { __freeBase: _f, ...data } = page.data;
  void _f;
  if (tpl.kind === "preset") {
    // Preset values fill in; anything the page already has stays.
    const merged: Record<string, unknown> = { ...tpl.data };
    for (const [k, val] of Object.entries(data)) if (val !== "" && val !== null && val !== undefined) merged[k] = val;
    return { templateKey: tpl.baseKey, mode: "template" as const, boxes: null, data: merged, section: page.section ?? tpl.section };
  }
  const content = contentFromPage(page.templateKey, data, page.section ?? tpl.section);
  return {
    templateKey: tpl.baseKey,
    mode: "free" as const,
    boxes: fillSlots(tpl.boxes, content),
    data: { ...data, __freeBase: tpl.freeBase },
    section: page.section ?? tpl.section,
  };
}

/** One-click apply: lays out the chosen pages from this template, keeping each page's text and photos. */
export async function applyTemplate(id: string, pageIds: string[]) {
  const { user, tpl } = await ownedTemplate(id);
  const ids = z.array(z.string().uuid()).min(1, "Choose at least one page").max(200).parse(pageIds);
  const rows = await db.query.pages.findMany({ where: and(inArray(pages.id, ids), eq(pages.orgId, user.org.id)) });
  if (rows.length !== ids.length) throw new Error("Page not found");
  const issueIds = [...new Set(rows.map((r) => r.issueId))];
  for (const iid of issueIds) {
    const issue = await db.query.issues.findFirst({ where: eq(issues.id, iid) });
    if (!issue) throw new Error("Issue not found");
    assertEditable(issue);
  }
  const locked = rows.filter((r) => r.status === "locked");
  if (locked.length) throw new Error(`Unlock page ${locked.map((r) => r.position).join(", ")} first`);
  await db.transaction(async (tx) => {
    for (const page of rows) {
      await tx
        .update(pages)
        .set({ ...layoutFor(tpl, page), customTemplateId: tpl.id, status: page.status === "empty" ? "draft" : page.status, updatedAt: new Date() })
        .where(eq(pages.id, page.id));
    }
  });
  for (const iid of issueIds) revalidatePath(`/issues/${iid}`);
  refresh(tpl.id);
  return rows.length;
}

/** Adds a new page made from this template, just before the back cover. */
export async function addPageFromTemplate(id: string, issueId: string) {
  const { user, tpl } = await ownedTemplate(id);
  const issue = await db.query.issues.findFirst({ where: and(eq(issues.id, issueId), eq(issues.orgId, user.org.id)) });
  if (!issue) throw new Error("Issue not found");
  assertEditable(issue);
  const pageId = await db.transaction(async (tx) => {
    const [{ max }] = await tx
      .select({ max: sql<number>`coalesce(max(${pages.position}), -1)` })
      .from(pages)
      .where(eq(pages.issueId, issueId));
    // Before the back cover when there is one; otherwise at the end.
    const position = Number(max) >= 1 ? Number(max) : Number(max) + 1;
    await tx
      .update(pages)
      .set({ position: sql`${pages.position} + 1` })
      .where(and(eq(pages.issueId, issueId), gt(pages.position, position - 1)));
    const values = layoutFor(tpl, { templateKey: tpl.baseKey, data: {}, section: tpl.section });
    const [row] = await tx
      .insert(pages)
      .values({ orgId: user.org.id, issueId, position, ...values, customTemplateId: tpl.id, status: "draft" })
      .returning();
    return row.id;
  });
  revalidatePath(`/issues/${issueId}`);
  refresh(tpl.id);
  return pageId;
}
