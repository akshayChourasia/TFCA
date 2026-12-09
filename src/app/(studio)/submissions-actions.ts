"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { assertEditable } from "@/lib/issue-state";
import { SUBMISSION_STATUSES } from "@/lib/submissions";

const { contentItems, pages, issues } = schema;

async function ownedSubmission(id: string) {
  const user = await requirePermission("pages.edit");
  const item = await db.query.contentItems.findFirst({ where: and(eq(contentItems.id, id), eq(contentItems.orgId, user.org.id)) });
  if (!item) throw new Error("Submission not found");
  return { user, item };
}

const refresh = () => {
  revalidatePath("/submissions");
  revalidatePath("/editorial");
};

export async function setSubmissionStatus(id: string, status: string) {
  const { item } = await ownedSubmission(id);
  const s = z.enum(Object.keys(SUBMISSION_STATUSES) as [keyof typeof SUBMISSION_STATUSES]).parse(status);
  await db.update(contentItems).set({ status: s }).where(eq(contentItems.id, item.id));
  refresh();
}

/** Sets a submission aside with a reason, e.g. "Keep for 2028". */
export async function setAside(id: string, note: string) {
  const { item } = await ownedSubmission(id);
  await db
    .update(contentItems)
    .set({ status: "rejected", note: z.string().trim().max(300).parse(note) || null })
    .where(eq(contentItems.id, item.id));
  refresh();
}

export async function assignEditor(id: string, userId: string | null) {
  const { user, item } = await ownedSubmission(id);
  if (userId) {
    const member = await db.query.teamUsers.findFirst({ where: and(eq(schema.teamUsers.id, userId), eq(schema.teamUsers.orgId, user.org.id)) });
    if (!member) throw new Error("Team member not found");
  }
  await db.update(contentItems).set({ assigneeId: userId }).where(eq(contentItems.id, item.id));
  refresh();
}

const blank = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

/**
 * Puts a submission on a page. Its edited text, author and photos fill the
 * page's empty fields; anything already on the page stays.
 */
export async function placeOnPage(id: string, pageId: string) {
  const { user, item } = await ownedSubmission(id);
  const page = await db.query.pages.findFirst({ where: and(eq(pages.id, pageId), eq(pages.orgId, user.org.id)) });
  if (!page) throw new Error("Page not found");
  const issue = await db.query.issues.findFirst({ where: eq(issues.id, page.issueId) });
  if (!issue) throw new Error("Issue not found");
  assertEditable(issue);
  const assets = await db.query.submissionAssets.findMany({ where: eq(schema.submissionAssets.contentId, item.id) });
  const firstPhoto = assets[0]?.url ?? "";
  const byline = [item.authorName, item.unit].filter(Boolean).join(", ");
  const fill: Record<string, unknown> = { title: item.title };
  if (page.templateKey === "story") Object.assign(fill, { personName: item.authorName ?? "", personRole: item.unit ?? "", body: item.body, photo: firstPhoto });
  else if (page.templateKey === "collage") Object.assign(fill, { photos: assets.map((a) => ({ src: a.url, caption: byline })) });
  else Object.assign(fill, { author: byline, body: item.body, image: firstPhoto });

  const data = { ...page.data };
  for (const [k, v] of Object.entries(fill)) if (blank(data[k]) && !blank(v)) data[k] = v;
  await db.transaction(async (tx) => {
    await tx
      .update(pages)
      .set({ data, status: page.status === "empty" ? "draft" : page.status, updatedAt: new Date() })
      .where(eq(pages.id, page.id));
    await tx
      .update(contentItems)
      .set({ pageId: page.id, issueId: page.issueId, status: item.status === "approved" || item.status === "rejected" ? "placed" : item.status })
      .where(eq(contentItems.id, item.id));
  });
  refresh();
  revalidatePath(`/issues/${page.issueId}`);
}
