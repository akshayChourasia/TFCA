import "server-only";
import { and, desc, eq, gt } from "drizzle-orm";
import { db, schema } from "@/db";

type Actor = { id: string; name: string; org: { id: string } };

export type PageSnapshot = {
  issueId: string;
  position: number;
  templateKey: string;
  section: string | null;
  mode: "template" | "free";
  data: Record<string, unknown>;
  boxes: unknown;
  status: string;
  customTemplateId?: string | null;
};

export const pageSnapshot = (p: typeof schema.pages.$inferSelect): PageSnapshot => ({
  issueId: p.issueId,
  position: p.position,
  templateKey: p.templateKey,
  section: p.section,
  mode: p.mode,
  data: p.data,
  boxes: p.boxes ?? null,
  status: p.status,
  customTemplateId: p.customTemplateId ?? null,
});

/** Edits by the same person to the same thing within this window share one entry, so autosave doesn't flood the log. */
const MERGE_MS = 10 * 60_000;

/**
 * Records a change. Pass `snapshot` (the record before the change) to make
 * it restorable. With `merge`, a recent entry of the same kind by the same
 * person on the same record is reused, keeping its older snapshot.
 */
export async function logActivity(
  actor: Actor,
  e: { kind: string; summary: string; entityType: string; entityId?: string | null; issueId?: string | null; snapshot?: Record<string, unknown> | null; merge?: boolean },
) {
  if (e.merge && e.entityId) {
    const recent = await db.query.activity.findFirst({
      where: and(
        eq(schema.activity.orgId, actor.org.id),
        eq(schema.activity.entityId, e.entityId),
        eq(schema.activity.kind, e.kind),
        gt(schema.activity.createdAt, new Date(Date.now() - MERGE_MS)),
      ),
      orderBy: desc(schema.activity.createdAt),
    });
    if (recent && recent.userId === actor.id && !recent.restoredAt) {
      await db.update(schema.activity).set({ createdAt: new Date(), summary: e.summary }).where(eq(schema.activity.id, recent.id));
      return;
    }
  }
  await db.insert(schema.activity).values({
    orgId: actor.org.id,
    issueId: e.issueId ?? null,
    userId: actor.id,
    userName: actor.name,
    kind: e.kind,
    summary: e.summary,
    entityType: e.entityType,
    entityId: e.entityId ?? null,
    snapshot: e.snapshot ?? null,
  });
}

/** What each kind of entry is called in the log, and whether it can be restored. */
export const ACTIVITY_KINDS: Record<string, { label: string; restore?: string }> = {
  "page.edit": { label: "Page edited", restore: "Restore this version" },
  "page.layout": { label: "Page layout changed", restore: "Restore this version" },
  "page.status": { label: "Page status" },
  "page.add": { label: "Page added" },
  "page.move": { label: "Page moved" },
  "page.delete": { label: "Page deleted", restore: "Bring the page back" },
  "page.restore": { label: "Page restored", restore: "Undo the restore" },
  "issue.status": { label: "Issue status" },
  "issue.archive": { label: "Issue archived" },
  "issue.trash": { label: "Issue moved to trash" },
  "issue.restore": { label: "Issue restored" },
  "issue.lock": { label: "Issue locked" },
  "issue.unlock": { label: "Issue unlocked" },
  "issue.clone": { label: "Issue cloned" },
  "issue.create": { label: "Issue created" },
  "issue.template": { label: "Issue template saved" },
  "content.edit": { label: "Entry edited", restore: "Restore this text" },
  "content.approve": { label: "Entry approved" },
  "member.delete": { label: "Member removed", restore: "Bring the member back" },
  "photo.delete": { label: "Photo deleted" },
  "deadline.plan": { label: "Schedule planned" },
  "deadline.done": { label: "Deadline done" },
  "brand.edit": { label: "Brand kit changed", restore: "Restore this look" },
  "export.all": { label: "Full data export" },
};
