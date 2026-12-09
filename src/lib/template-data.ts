import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadIssue } from "@/lib/issue-data";
import type { RenderContext } from "@/templates/types";

/**
 * What the template gallery and builder render with: the newest issue that
 * isn't trashed (for real brand, team and directory data), or a stand-in.
 */
export async function templateContext(org: typeof schema.organizations.$inferSelect) {
  const latest = await db.query.issues.findFirst({
    where: and(eq(schema.issues.orgId, org.id), isNull(schema.issues.deletedAt), isNull(schema.issues.archivedAt)),
    orderBy: [desc(schema.issues.year), desc(schema.issues.createdAt)],
  });
  const loaded = latest ? await loadIssue(org.id, latest.id) : null;
  const ctx: Omit<RenderContext, "section"> = loaded
    ? { ...loaded.ctx, pageNumber: 11 }
    : { brand: org.brand, pageNumber: 11, issue: { title: org.shortName, year: new Date().getFullYear(), editionLabel: null }, directory: [], team: [], contents: [] };
  return { ctx, issue: loaded?.issue ?? null, pages: loaded?.pages ?? [] };
}
