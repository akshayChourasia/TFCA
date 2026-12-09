import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { CATEGORIES, LANGUAGES, SOURCES, SUBMISSION_STATUSES, formatNumber, wordCount } from "@/lib/submissions";

export const runtime = "nodejs";

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  // Quote everything; neutralise spreadsheet formulas.
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/** All submissions as a CSV roster. */
export async function GET() {
  let user;
  try {
    user = await requirePermission("pages.edit");
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 403 });
  }
  const rows = await db.query.contentItems.findMany({
    where: eq(schema.contentItems.orgId, user.org.id),
    orderBy: asc(schema.contentItems.number),
  });
  const header = ["Number", "Received", "Name", "Flat", "Mobile", "Category", "Language", "Source", "Title", "Words", "Status", "Consent", "Under 18", "Parent", "Note"];
  const lines = rows.map((r) =>
    [
      formatNumber(r.number),
      r.createdAt.toISOString().slice(0, 10),
      r.authorName,
      r.unit,
      r.phone,
      CATEGORIES[r.category as keyof typeof CATEGORIES] ?? r.category,
      LANGUAGES[r.language as keyof typeof LANGUAGES] ?? r.language,
      SOURCES[r.source],
      r.title,
      wordCount(r.body),
      SUBMISSION_STATUSES[r.status],
      r.consent ? "Yes" : "No",
      r.isMinor ? "Yes" : "No",
      r.parentName,
      r.note,
    ]
      .map(cell)
      .join(","),
  );
  return new Response("﻿" + [header.map(cell).join(","), ...lines].join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${user.org.shortName}-submissions.csv"`,
    },
  });
}
