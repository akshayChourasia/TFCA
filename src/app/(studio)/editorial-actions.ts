"use server";

import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { can, type Permission } from "@/lib/roles";
import { assertEditable } from "@/lib/issue-state";
import { SIGNOFF_ITEMS, signoffDone, type SignoffKey, type StyleRule } from "@/lib/editorial";
import { fillSlots } from "@/lib/slots";
import { logActivity, pageSnapshot } from "@/lib/activity";

const { contentItems, pages, issues } = schema;

async function owned(id: string, permission: Permission = "pages.edit") {
  const user = await requirePermission(permission);
  const item = await db.query.contentItems.findFirst({ where: and(eq(contentItems.id, id), eq(contentItems.orgId, user.org.id)) });
  if (!item) throw new Error("Submission not found");
  return { user, item };
}

const refresh = () => {
  revalidatePath("/editorial");
  revalidatePath("/submissions");
};

/** Saves the edited title and text. The original is never changed. */
export async function saveEdit(id: string, input: { title: string; body: string }) {
  const { user, item } = await owned(id);
  const v = z.object({ title: z.string().trim().min(1).max(200), body: z.string().max(60_000) }).parse(input);
  const changed = v.title !== item.title || v.body !== item.body;
  if (!changed) return;
  // Editing approved text sends it back for a fresh sign-off.
  const reopen = item.status === "approved";
  await db
    .update(contentItems)
    .set({
      title: v.title,
      body: v.body,
      editedAt: new Date(),
      ...(reopen ? { status: "proofreading" as const, approvedAt: null, approvedById: null } : {}),
      ...(item.status === "received" || item.status === "shortlisted" ? { status: "editing" as const } : {}),
    })
    .where(eq(contentItems.id, item.id));
  await logActivity(user, {
    kind: "content.edit",
    summary: `#${String(item.number).padStart(3, "0")} “${v.title}” edited`,
    entityType: "content",
    entityId: item.id,
    issueId: item.issueId,
    snapshot: { title: item.title, body: item.body },
    merge: true,
  });
  refresh();
}

export async function setReviewer(id: string, userId: string | null) {
  const { user, item } = await owned(id);
  if (userId) {
    const m = await db.query.teamUsers.findFirst({ where: and(eq(schema.teamUsers.id, userId), eq(schema.teamUsers.orgId, user.org.id)) });
    if (!m) throw new Error("Team member not found");
  }
  await db.update(contentItems).set({ reviewerId: userId }).where(eq(contentItems.id, item.id));
  refresh();
}

/** Picks the page the text is being fitted to (for the word budget). */
export async function setTargetPage(id: string, pageId: string | null) {
  const { user, item } = await owned(id);
  if (pageId) {
    const p = await db.query.pages.findFirst({ where: and(eq(pages.id, pageId), eq(pages.orgId, user.org.id)) });
    if (!p) throw new Error("Page not found");
  }
  await db.update(contentItems).set({ targetPageId: pageId }).where(eq(contentItems.id, item.id));
  refresh();
}

/** Ticks or unticks one sign-off item. Ticking consent also records consent on the entry. */
export async function setSignoff(id: string, key: string, done: boolean) {
  const { user, item } = await owned(id);
  const k = z.enum(Object.keys(SIGNOFF_ITEMS) as [SignoffKey]).parse(key);
  const signoff = { ...item.signoff };
  if (done) signoff[k] = { by: user.name, at: new Date().toISOString() };
  else delete signoff[k];
  const unapprove = !done && item.status === "approved";
  await db
    .update(contentItems)
    .set({
      signoff,
      ...(k === "consent" ? { consent: done } : {}),
      ...(unapprove ? { status: "proofreading" as const, approvedAt: null, approvedById: null } : {}),
    })
    .where(eq(contentItems.id, item.id));
  refresh();
}

/** Final approval by a chief editor or proofreader. Needs every sign-off item ticked. */
export async function approveForLayout(id: string) {
  const { user, item } = await owned(id, "pages.approve");
  if (!signoffDone(item.signoff)) throw new Error("Tick every sign-off item first");
  if (!item.consent) throw new Error("This entry has no consent to print");
  await db
    .update(contentItems)
    .set({ status: item.pageId ? "placed" : "approved", approvedAt: new Date(), approvedById: user.id })
    .where(eq(contentItems.id, item.id));
  await logActivity(user, { kind: "content.approve", summary: `#${String(item.number).padStart(3, "0")} “${item.title}” approved for layout`, entityType: "content", entityId: item.id, issueId: item.issueId });
  refresh();
}

/**
 * Sends approved text to its page. Unlike "place on page" from the inbox,
 * this replaces the page's title, byline and body with the approved text;
 * photos already on the page stay.
 */
export async function sendToFlatplan(id: string, pageId: string) {
  const { user, item } = await owned(id);
  if (item.status !== "approved" && item.status !== "placed") throw new Error("Approve the text before sending it to the page");
  const page = await db.query.pages.findFirst({ where: and(eq(pages.id, pageId), eq(pages.orgId, user.org.id)) });
  if (!page) throw new Error("Page not found");
  const issue = await db.query.issues.findFirst({ where: eq(issues.id, page.issueId) });
  if (!issue) throw new Error("Issue not found");
  assertEditable(issue);
  const assets = await db.query.submissionAssets.findMany({ where: eq(schema.submissionAssets.contentId, item.id) });
  const photo = assets[0]?.url;
  const byline = [item.authorName, item.unit].filter(Boolean).join(", ");
  const data: Record<string, unknown> = { ...page.data, title: item.title };
  if (page.templateKey === "story") Object.assign(data, { personName: item.authorName ?? "", personRole: item.unit ?? "", body: item.body });
  else if (page.templateKey === "collage") {
    if (!Array.isArray(data.photos) || data.photos.length === 0) data.photos = assets.map((a) => ({ src: a.url, caption: byline }));
  } else Object.assign(data, { author: byline, body: item.body });
  const imageKey = page.templateKey === "story" ? "photo" : "image";
  if (photo && page.templateKey !== "collage" && !data[imageKey]) data[imageKey] = photo;
  // Free-layout pages made from a custom template take the text through their slots.
  let boxes = page.boxes;
  if (page.mode === "free") {
    if (!boxes?.some((b) => b.slot)) throw new Error("This page is in free layout with no content slots. Paste the text into its boxes instead.");
    boxes = fillSlots(boxes, { title: item.title, author: byline, body: item.body, photo, section: page.section ?? undefined });
  }
  await db.transaction(async (tx) => {
    await tx.update(pages).set({ data, boxes, status: page.status === "empty" ? "draft" : page.status, updatedAt: new Date() }).where(eq(pages.id, page.id));
    await tx.update(contentItems).set({ pageId: page.id, targetPageId: page.id, issueId: page.issueId, status: "placed" }).where(eq(contentItems.id, item.id));
  });
  await logActivity(user, { kind: "page.edit", summary: `Page ${page.position + 1} filled with “${item.title}” from the Editorial desk`, entityType: "page", entityId: page.id, issueId: page.issueId, snapshot: pageSnapshot(page) });
  refresh();
  revalidatePath(`/issues/${page.issueId}`);
}

export async function addNote(id: string, body: string) {
  const { user, item } = await owned(id);
  const text = z.string().trim().min(1).max(2000).parse(body);
  await db.insert(schema.contentNotes).values({ orgId: user.org.id, contentId: item.id, authorId: user.id, body: text });
  refresh();
}

export async function deleteNote(noteId: string) {
  const user = await requirePermission("pages.edit");
  const note = await db.query.contentNotes.findFirst({ where: and(eq(schema.contentNotes.id, noteId), eq(schema.contentNotes.orgId, user.org.id)) });
  if (!note) throw new Error("Note not found");
  if (note.authorId !== user.id && !can(user.role, "pages.approve")) throw new Error("You can only delete your own notes");
  await db.delete(schema.contentNotes).where(eq(schema.contentNotes.id, note.id));
  refresh();
}

const ruleSchema = z.object({
  id: z.string().max(40).optional(),
  find: z.string().trim().min(1).max(80),
  replace: z.string().trim().max(80),
  note: z.string().trim().max(200),
});

/** Replaces the township's house style rules. Chief editors, proofreaders and admins only. */
export async function saveHouseStyle(rules: { id?: string; find: string; replace: string; note: string }[]) {
  const user = await requirePermission("pages.approve");
  const parsed = z.array(ruleSchema).max(300).parse(rules);
  const seen = new Set<string>();
  const clean: StyleRule[] = [];
  for (const r of parsed) {
    if (seen.has(r.find)) continue;
    seen.add(r.find);
    clean.push({ id: r.id || randomUUID(), find: r.find, replace: r.replace, note: r.note });
  }
  await db.update(schema.organizations).set({ houseStyle: clean }).where(eq(schema.organizations.id, user.org.id));
  refresh();
}
