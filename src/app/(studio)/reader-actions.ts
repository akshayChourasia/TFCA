"use server";

import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";

const { issues } = schema;

async function ownedIssue(issueId: string) {
  const user = await requirePermission("export");
  const issue = await db.query.issues.findFirst({ where: and(eq(issues.id, issueId), eq(issues.orgId, user.org.id)) });
  if (!issue || issue.deletedAt) throw new Error("Issue not found");
  return issue;
}

const refresh = (id: string, token?: string | null) => {
  revalidatePath(`/issues/${id}/export`);
  if (token) revalidatePath(`/read/${token}`);
};

/** Puts the issue online at an unlisted link. Keeps the same link if it was published before. */
export async function publishReader(issueId: string) {
  const issue = await ownedIssue(issueId);
  const token = issue.readerToken ?? randomBytes(12).toString("base64url");
  await db.update(issues).set({ readerToken: token, readerPublishedAt: new Date() }).where(eq(issues.id, issue.id));
  refresh(issue.id, token);
  return token;
}

/** Takes the issue offline. The link stops working but is kept, so republishing reuses it. */
export async function unpublishReader(issueId: string) {
  const issue = await ownedIssue(issueId);
  await db.update(issues).set({ readerPublishedAt: null }).where(eq(issues.id, issue.id));
  refresh(issue.id, issue.readerToken);
}

/** A new link, so anyone holding the old one loses access. */
export async function resetReaderLink(issueId: string) {
  const issue = await ownedIssue(issueId);
  const token = randomBytes(12).toString("base64url");
  await db.update(issues).set({ readerToken: token }).where(eq(issues.id, issue.id));
  refresh(issue.id, issue.readerToken);
  return token;
}

export async function setReaderDirectory(issueId: string, include: boolean) {
  const issue = await ownedIssue(issueId);
  await db.update(issues).set({ readerIncludeDirectory: include }).where(eq(issues.id, issue.id));
  refresh(issue.id, issue.readerToken);
}
