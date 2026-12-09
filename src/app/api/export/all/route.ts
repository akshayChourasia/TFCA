import { createReadStream } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { privateDir, uploadDir } from "@/lib/uploads";
import { zipStream, type ZipSource } from "@/lib/zip";
import { logActivity } from "@/lib/activity";

export const runtime = "nodejs";
export const maxDuration = 300;

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
function csv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "﻿";
  const keys = Object.keys(rows[0]);
  return "﻿" + [keys.map(cell).join(","), ...rows.map((r) => keys.map((k) => cell(r[k])).join(","))].join("\r\n");
}

async function* fileStream(file: string): AsyncIterable<Uint8Array> {
  for await (const chunk of createReadStream(file)) yield chunk as Uint8Array;
}

/** Files under `dir`, including sub-folders (residents' photos are in uploads/<org>/submissions), as relative paths. */
async function listFiles(dir: string, prefix = ""): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(path.join(dir, prefix), { withFileTypes: true });
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const e of entries) {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isFile()) out.push(rel);
    else if (e.isDirectory()) out.push(...(await listFiles(dir, rel)));
  }
  return out;
}

/**
 * GET /api/export/all — everything the township has, as one ZIP: data.json
 * (all records), a CSV per table, uploaded photos and kept print PDFs.
 * Passwords, sessions and private link tokens are left out.
 */
export async function GET() {
  let user;
  try {
    user = await requirePermission("team.manage");
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 403 });
  }
  const org = user.org;
  const [team, members, issues, pages, templates, entries, notes, subAssets, media, advertisers, bookings, invoices, budget, orders, deadlines, activity] = await Promise.all([
    db.query.teamUsers.findMany({ where: eq(schema.teamUsers.orgId, org.id), columns: { passwordHash: false } }),
    db.query.members.findMany({ where: eq(schema.members.orgId, org.id), columns: { updateToken: false } }),
    db.query.issues.findMany({ where: eq(schema.issues.orgId, org.id), columns: { readerToken: false } }),
    db.query.pages.findMany({ where: eq(schema.pages.orgId, org.id) }),
    db.query.customTemplates.findMany({ where: eq(schema.customTemplates.orgId, org.id) }),
    db.query.contentItems.findMany({ where: eq(schema.contentItems.orgId, org.id) }),
    db.query.contentNotes.findMany({ where: eq(schema.contentNotes.orgId, org.id) }),
    db.query.submissionAssets.findMany({ where: eq(schema.submissionAssets.orgId, org.id) }),
    db.query.mediaAssets.findMany({ where: eq(schema.mediaAssets.orgId, org.id) }),
    db.query.advertisers.findMany({ where: eq(schema.advertisers.orgId, org.id) }),
    db.query.adBookings.findMany({ where: eq(schema.adBookings.orgId, org.id), columns: { proofToken: false } }),
    db.query.invoices.findMany({ where: eq(schema.invoices.orgId, org.id) }),
    db.query.budgetLines.findMany({ where: eq(schema.budgetLines.orgId, org.id) }),
    db.query.printOrders.findMany({ where: eq(schema.printOrders.orgId, org.id) }),
    db.query.deadlines.findMany({ where: eq(schema.deadlines.orgId, org.id) }),
    db.query.activity.findMany({ where: eq(schema.activity.orgId, org.id) }),
  ]);
  const issueIds = issues.map((i) => i.id);
  const rates = issueIds.length ? await db.query.rateCard.findMany({ where: inArray(schema.rateCard.issueId, issueIds) }) : [];
  const tables: Record<string, Record<string, unknown>[]> = {
    team,
    members,
    issues,
    pages,
    custom_templates: templates,
    entries,
    entry_notes: notes,
    entry_photos: subAssets,
    photos: media,
    advertisers,
    ad_bookings: bookings,
    invoices,
    rate_card: rates,
    budget_lines: budget,
    print_orders: orders,
    deadlines,
    activity,
  };
  const { id: _id, ...orgInfo } = org;
  void _id;
  const stamp = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const readme = `${org.name} — full export, ${stamp}

data.json        every record, as JSON (open with any JSON viewer, or give it to a developer)
csv/             the same records as spreadsheets, one file per table
uploads/         every photo and ad artwork that was uploaded
printed/         print PDFs kept when issues were locked

Left out on purpose: passwords, login sessions, and private link codes
(self-update links, proof links, the web reader link).
`;
  await logActivity(user, { kind: "export.all", summary: "Full data export downloaded", entityType: "org", entityId: null });

  async function* files(): AsyncIterable<ZipSource> {
    yield { name: "README.txt", data: readme };
    yield { name: "data.json", data: JSON.stringify({ exportedAt: new Date().toISOString(), organization: orgInfo, ...tables }, null, 2) };
    for (const [name, rows] of Object.entries(tables)) yield { name: `csv/${name}.csv`, data: csv(rows) };
    const up = path.join(uploadDir(), org.slug);
    for (const f of await listFiles(up)) yield { name: `uploads/${f}`, stream: () => fileStream(path.join(up, f)) };
    const printed = path.join(privateDir(), org.id, "printed");
    for (const f of await listFiles(printed)) yield { name: `printed/${f}`, stream: () => fileStream(path.join(printed, f)) };
  }

  return new Response(zipStream(files()), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${org.slug}-full-export-${stamp}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
