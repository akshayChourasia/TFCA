import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { SIGNOFF_ITEMS, applyHouseStyle, type SignoffKey } from "@/lib/editorial";
import { CATEGORIES, SUBMISSION_STATUSES, formatNumber, wordCount } from "@/lib/submissions";

export const runtime = "nodejs";

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/** Editorial report: where every entry stands, who has it, and what is still to check. */
export async function GET() {
  let user;
  try {
    user = await requirePermission("pages.edit");
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 403 });
  }
  const [rows, team, pageRows] = await Promise.all([
    db.query.contentItems.findMany({ where: eq(schema.contentItems.orgId, user.org.id), orderBy: asc(schema.contentItems.number) }),
    db.query.teamUsers.findMany({ where: eq(schema.teamUsers.orgId, user.org.id) }),
    db.query.pages.findMany({ where: eq(schema.pages.orgId, user.org.id) }),
  ]);
  const who = (id: string | null) => team.find((t) => t.id === id)?.name ?? "";
  const keys = Object.keys(SIGNOFF_ITEMS) as SignoffKey[];
  const header = ["Number", "Title", "Resident", "Category", "Status", "Editor", "Reviewer", "Words (original)", "Words (edited)", "Style issues left", ...keys.map((k) => SIGNOFF_ITEMS[k].label), "Approved by", "Page"];
  const lines = rows.map((r) =>
    [
      formatNumber(r.number),
      r.title,
      r.authorName,
      CATEGORIES[r.category as keyof typeof CATEGORIES] ?? r.category,
      SUBMISSION_STATUSES[r.status],
      who(r.assigneeId),
      who(r.reviewerId),
      wordCount(r.originalBody),
      wordCount(r.body),
      applyHouseStyle(r.body, user.org.houseStyle).total,
      ...keys.map((k) => (r.signoff[k] ? `${r.signoff[k]!.by} ${r.signoff[k]!.at.slice(0, 10)}` : "")),
      who(r.approvedById),
      pageRows.find((p) => p.id === r.pageId)?.position ?? "",
    ]
      .map(cell)
      .join(","),
  );
  return new Response("﻿" + [header.map(cell).join(","), ...lines].join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${user.org.slug}-editorial-report.csv"`,
    },
  });
}
