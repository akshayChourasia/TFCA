import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { imageSize } from "@/lib/image-size";
import { uploadDir } from "@/lib/uploads";
import { todayIST } from "@/lib/deadlines";
import { CATEGORIES, LANGUAGES, type Category } from "@/lib/submissions";

const IMAGE_TYPES = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

export type NewSubmission = {
  title: string;
  authorName: string;
  unit?: string | null;
  phone?: string | null;
  email?: string | null;
  category: Category;
  language: keyof typeof LANGUAGES;
  source: "form" | "whatsapp" | "paper" | "email" | "docx";
  body: string;
  consent: boolean;
  isMinor: boolean;
  parentName?: string | null;
  issueId?: string | null;
};

/** Checks uploaded files before anything is stored. Returns an error message or null. */
export function checkFiles(files: File[]) {
  if (files.length > MAX_FILES) return `Attach at most ${MAX_FILES} photos.`;
  for (const f of files) {
    if (!IMAGE_TYPES.has(f.type)) return `${f.name}: use JPG, PNG or WebP.`;
    if (f.size > MAX_FILE_BYTES) return `${f.name} is larger than 25 MB.`;
  }
  return null;
}

/** Stores a submission and its photos. Numbers run per township (#001, #002, ...). */
export async function createSubmission(org: { id: string; slug: string }, input: NewSubmission, files: File[]) {
  if (!(input.category in CATEGORIES)) throw new Error("Unknown category");
  const stored: { url: string; fileName: string; widthPx: number | null; heightPx: number | null; bytes: number }[] = [];
  if (files.length) {
    const dir = path.join(uploadDir(), org.slug, "submissions");
    await mkdir(dir, { recursive: true });
    for (const f of files) {
      const buf = Buffer.from(await f.arrayBuffer());
      const size = imageSize(buf);
      const name = `${randomUUID()}.${IMAGE_TYPES.get(f.type)}`;
      await writeFile(path.join(dir, name), buf);
      stored.push({ url: `/uploads/${org.slug}/submissions/${name}`, fileName: f.name.slice(0, 200), widthPx: size?.width ?? null, heightPx: size?.height ?? null, bytes: f.size });
    }
  }
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"submissions:" + org.id}))`);
    const [{ max }] = await tx
      .select({ max: sql<number>`coalesce(max(${schema.contentItems.number}), 0)` })
      .from(schema.contentItems)
      .where(eq(schema.contentItems.orgId, org.id));
    const [row] = await tx
      .insert(schema.contentItems)
      .values({
        orgId: org.id,
        issueId: input.issueId ?? null,
        number: Number(max) + 1,
        title: input.title,
        originalTitle: input.title,
        authorName: input.authorName,
        unit: input.unit || null,
        phone: input.phone || null,
        email: input.email || null,
        category: input.category,
        language: input.language,
        source: input.source,
        originalBody: input.body,
        body: input.body,
        consent: input.consent,
        isMinor: input.isMinor,
        parentName: input.parentName || null,
      })
      .returning();
    if (stored.length) {
      await tx.insert(schema.submissionAssets).values(stored.map((s) => ({ ...s, orgId: org.id, contentId: row.id })));
    }
    return row;
  });
}

/** The issue new submissions belong to: the newest issue that isn't archived, trashed or locked. */
export async function currentIssueId(orgId: string) {
  const rows = await db.query.issues.findMany({
    where: eq(schema.issues.orgId, orgId),
    orderBy: (t, { desc }) => [desc(t.year), desc(t.createdAt)],
  });
  return rows.find((r) => !r.archivedAt && !r.deletedAt && !r.lockedAt)?.id ?? null;
}

/** When the public entry form closes for the current issue, from its "Entries close" deadline. */
export async function entriesWindow(orgId: string) {
  const issueId = await currentIssueId(orgId);
  if (!issueId) return { closesOn: null, closed: false };
  const d = await db.query.deadlines.findFirst({
    where: (t, { and, eq }) => and(eq(t.issueId, issueId), eq(t.kind, "submissions")),
    orderBy: (t, { asc }) => [asc(t.dueOn)],
  });
  if (!d) return { closesOn: null, closed: false };
  return { closesOn: d.dueOn, closed: todayIST() > d.dueOn };
}
