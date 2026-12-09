import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";

export const runtime = "nodejs";

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
const stamp = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "short", hourCycle: "h23" }).format(d) : "");

/** The members list as CSV, with the consent audit (who agreed to print, how and when). */
export async function GET() {
  let user;
  try {
    user = await requirePermission("members.manage");
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 403 });
  }
  const rows = await db.query.members.findMany({ where: eq(schema.members.orgId, user.org.id), orderBy: [asc(schema.members.unit), asc(schema.members.name)] });
  const now = new Date();
  const header = ["name", "name_hi", "flat", "sector", "mobile", "family", "email", "profession", "emergency_name", "emergency_phone", "consent", "consent_source", "consent_at", "self_updated_at", "update_link_live", "notes"];
  const body = rows.map((m) => [
    m.name, m.nameHi, m.unit, m.sector, m.phone, m.household, m.email, m.profession, m.emergencyName, m.emergencyPhone,
    m.showInDirectory ? "yes" : "no", m.consentSource, stamp(m.consentAt), stamp(m.selfUpdatedAt),
    m.updateTokenExpiresAt && m.updateTokenExpiresAt > now ? "yes" : "no", m.notes,
  ]);
  return new Response("﻿" + [header, ...body].map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${user.org.slug}-members.csv"` },
  });
}
