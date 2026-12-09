import "server-only";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";

export type Photo = {
  id: string;
  kind: "upload" | "submission";
  url: string;
  fileName: string;
  widthPx: number | null;
  heightPx: number | null;
  caption: string | null;
  credit: string | null;
  tags: string[];
  createdAt: Date;
  /** For resident photos: the entry it came with. */
  entry: { id: string; number: number; title: string; author: string | null; consent: boolean } | null;
  usedOn: { issueId: string; label: string; pageId: string | null }[];
};

/** Widest a photo prints sharp (300 dpi), in centimetres. */
export const sharpCm = (widthPx: number | null) => (widthPx ? Math.round((widthPx / 300) * 2.54 * 10) / 10 : null);
/** Below this a photo can't fill even a half-page column (about 9 cm) sharply. */
export const LOW_RES_PX = 1063;

/** Every photo the township has: team uploads and residents' submissions, with where each is used. */
export async function loadPhotos(orgId: string): Promise<Photo[]> {
  const [uploads, subs, issues] = await Promise.all([
    db.query.mediaAssets.findMany({ where: eq(schema.mediaAssets.orgId, orgId), orderBy: desc(schema.mediaAssets.createdAt) }),
    db.query.submissionAssets.findMany({ where: eq(schema.submissionAssets.orgId, orgId), orderBy: desc(schema.submissionAssets.createdAt) }),
    db.query.issues.findMany({ where: and(eq(schema.issues.orgId, orgId), isNull(schema.issues.deletedAt)) }),
  ]);
  const issueIds = issues.map((i) => i.id);
  const [pageRows, bookings, entries] = await Promise.all([
    issueIds.length
      ? db.query.pages.findMany({ where: inArray(schema.pages.issueId, issueIds), columns: { id: true, issueId: true, position: true, data: true, boxes: true } })
      : [],
    issueIds.length ? db.query.adBookings.findMany({ where: inArray(schema.adBookings.issueId, issueIds), columns: { issueId: true, artworkUrl: true } }) : [],
    subs.length ? db.query.contentItems.findMany({ where: inArray(schema.contentItems.id, [...new Set(subs.map((s) => s.contentId))]) }) : [],
  ]);
  const issueLabel = (id: string) => {
    const i = issues.find((x) => x.id === id);
    return i ? `${i.year}` : "";
  };
  const pageText = pageRows.map((p) => ({ p, text: JSON.stringify(p.data) + JSON.stringify(p.boxes ?? []) }));
  const usage = (url: string) => {
    const out: Photo["usedOn"] = pageText
      .filter(({ text }) => text.includes(url))
      .map(({ p }) => ({ issueId: p.issueId, pageId: p.id, label: `${issueLabel(p.issueId)} · page ${p.position + 1}` }));
    for (const b of bookings) if (b.artworkUrl === url) out.push({ issueId: b.issueId, pageId: null, label: `${issueLabel(b.issueId)} · ad artwork` });
    return out;
  };
  return [
    ...uploads.map((u) => ({
      id: u.id,
      kind: "upload" as const,
      url: u.url,
      fileName: u.fileName,
      widthPx: u.widthPx,
      heightPx: u.heightPx,
      caption: u.caption,
      credit: u.credit,
      tags: u.tags,
      createdAt: u.createdAt,
      entry: null,
      usedOn: usage(u.url),
    })),
    ...subs.map((s) => {
      const e = entries.find((x) => x.id === s.contentId);
      return {
        id: s.id,
        kind: "submission" as const,
        url: s.url,
        fileName: s.fileName,
        widthPx: s.widthPx,
        heightPx: s.heightPx,
        caption: null,
        credit: e?.authorName ?? null,
        tags: [],
        createdAt: s.createdAt,
        entry: e ? { id: e.id, number: e.number, title: e.title, author: e.authorName, consent: e.consent } : null,
        usedOn: usage(s.url),
      };
    }),
  ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}
