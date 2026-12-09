"use server";

import { randomBytes } from "node:crypto";
import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { assertEditable } from "@/lib/issue-state";
import { logActivity } from "@/lib/activity";
import { DIRECTORY_PER_PAGE, directoryPagesNeeded, memberKey, type ImportRow } from "@/lib/members";

const { members, pages, issues } = schema;
const PERM = "members.manage" as const;

async function ownedMember(id: string) {
  const user = await requirePermission(PERM);
  const m = await db.query.members.findFirst({ where: and(eq(members.id, id), eq(members.orgId, user.org.id)) });
  if (!m) throw new Error("Member not found");
  return { user, m };
}

const refresh = () => revalidatePath("/members");

const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || null);
const phone = z
  .string()
  .trim()
  .max(20)
  .optional()
  .transform((v) => (v ? v.replace(/[^\d+]/g, "") : null))
  .refine((v) => !v || v.replace(/\D/g, "").length >= 10, "Mobile number looks too short");

const memberInput = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  nameHi: opt(120),
  unit: opt(40),
  sector: opt(60),
  phone,
  household: opt(300),
  email: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => v || null)
    .refine((v) => !v || /^\S+@\S+\.\S+$/.test(v), "Email looks wrong"),
  emergencyName: opt(120),
  emergencyPhone: phone,
  profession: opt(80),
  notes: opt(500),
  showInDirectory: z.boolean(),
});
export type MemberInput = z.input<typeof memberInput>;

export async function saveMember(id: string | null, input: MemberInput) {
  const user = await requirePermission(PERM);
  const v = memberInput.parse(input);
  if (id) {
    const { m } = await ownedMember(id);
    const consentChanged = m.showInDirectory !== v.showInDirectory;
    await db
      .update(members)
      .set({ ...v, updatedAt: new Date(), ...(consentChanged ? { consentAt: new Date(), consentSource: "team" as const } : {}) })
      .where(eq(members.id, m.id));
  } else {
    await db.insert(members).values({ ...v, orgId: user.org.id, consentAt: new Date(), consentSource: "team" });
  }
  refresh();
}

export async function setConsent(id: string, on: boolean) {
  const { m } = await ownedMember(id);
  await db.update(members).set({ showInDirectory: on, consentAt: new Date(), consentSource: "team", updatedAt: new Date() }).where(eq(members.id, m.id));
  refresh();
}

export async function deleteMember(id: string) {
  const { user, m } = await ownedMember(id);
  await db.delete(members).where(eq(members.id, m.id));
  // The private self-update link is not kept: a restored member gets a new one if needed.
  const { id: _id, orgId: _org, updateToken: _t, updateTokenExpiresAt: _te, ...rest } = m;
  void [_id, _org, _t, _te];
  await logActivity(user, { kind: "member.delete", summary: `${m.name}${m.unit ? ` (${m.unit})` : ""} removed from members`, entityType: "member", entityId: m.id, snapshot: { ...rest, id: m.id } });
  refresh();
}

const importRow = z.object({
  name: z.string().trim().min(1).max(120),
  nameHi: z.string().trim().max(120).optional(),
  unit: z.string().trim().max(40).optional(),
  sector: z.string().trim().max(60).optional(),
  phone: z.string().trim().max(20).optional(),
  household: z.string().trim().max(300).optional(),
  email: z.string().trim().max(200).optional(),
  consent: z.boolean().optional(),
});

/**
 * Imports a roster. Rows matching an existing member (same flat and name)
 * update them; others are added. Empty cells never wipe existing details.
 * Consent comes from the file when it has a consent column, otherwise new
 * members are left out of print until someone records consent.
 */
export async function importMembers(rows: ImportRow[]) {
  const user = await requirePermission(PERM);
  const parsed = z.array(importRow).min(1, "Nothing to import").max(5000).parse(rows);
  const existing = await db.query.members.findMany({ where: eq(members.orgId, user.org.id) });
  const byKey = new Map(existing.map((m) => [memberKey(m), m]));
  let added = 0;
  let updated = 0;
  await db.transaction(async (tx) => {
    for (const r of parsed) {
      const found = byKey.get(memberKey(r));
      const details = Object.fromEntries(
        Object.entries({ nameHi: r.nameHi, unit: r.unit, sector: r.sector, phone: r.phone, household: r.household, email: r.email }).filter(([, v]) => v),
      );
      if (found) {
        await tx
          .update(members)
          .set({
            ...details,
            ...(r.consent !== undefined && r.consent !== found.showInDirectory ? { showInDirectory: r.consent, consentAt: new Date(), consentSource: "import" as const } : {}),
            updatedAt: new Date(),
          })
          .where(eq(members.id, found.id));
        updated++;
      } else {
        const [row] = await tx
          .insert(members)
          .values({
            orgId: user.org.id,
            name: r.name,
            ...details,
            showInDirectory: r.consent ?? false,
            consentAt: r.consent !== undefined ? new Date() : null,
            consentSource: r.consent !== undefined ? "import" : null,
          })
          .returning();
        byKey.set(memberKey(row), row);
        added++;
      }
    }
  });
  refresh();
  return { added, updated };
}

const LINK_DAYS = 30;

/** Creates a fresh self-update link for a resident. Returns the token. */
export async function createUpdateLink(id: string) {
  const { m } = await ownedMember(id);
  const token = randomBytes(24).toString("base64url");
  await db
    .update(members)
    .set({ updateToken: token, updateTokenExpiresAt: new Date(Date.now() + LINK_DAYS * 86400_000) })
    .where(eq(members.id, m.id));
  refresh();
  return token;
}

/** Self-update links for everyone who has a mobile number and no live link yet. Returns how many were made. */
export async function createAllUpdateLinks() {
  const user = await requirePermission(PERM);
  const all = await db.query.members.findMany({ where: eq(members.orgId, user.org.id) });
  const now = new Date();
  const need = all.filter((m) => m.phone && !(m.updateToken && m.updateTokenExpiresAt && m.updateTokenExpiresAt > now));
  for (const m of need) {
    await db
      .update(members)
      .set({ updateToken: randomBytes(24).toString("base64url"), updateTokenExpiresAt: new Date(Date.now() + LINK_DAYS * 86400_000) })
      .where(eq(members.id, m.id));
  }
  refresh();
  return need.length;
}

/**
 * Makes the issue's directory pages match the roster: one page per 60
 * residents who agreed to print, in order. Missing pages are added after the
 * last directory page (or before the back cover); spare ones are removed.
 */
export async function generateDirectoryPages(issueId: string) {
  const user = await requirePermission(PERM);
  const issue = await db.query.issues.findFirst({ where: and(eq(issues.id, issueId), eq(issues.orgId, user.org.id)) });
  if (!issue) throw new Error("Issue not found");
  assertEditable(issue);
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(members)
    .where(and(eq(members.orgId, user.org.id), eq(members.showInDirectory, true)));
  const needed = directoryPagesNeeded(Number(n));
  return db.transaction(async (tx) => {
    const all = await tx.query.pages.findMany({ where: eq(pages.issueId, issue.id), orderBy: asc(pages.position) });
    const dir = all.filter((p) => p.templateKey === "directory");
    if (dir.some((p) => p.status === "locked")) throw new Error("A directory page is locked. Unlock it first.");
    // Remove spare pages from the end.
    const spare = dir.slice(needed);
    if (spare.length) await tx.delete(pages).where(inArray(pages.id, spare.map((p) => p.id)));
    // Add missing pages after the last directory page, or before the back cover.
    const missing = needed - Math.min(dir.length, needed);
    if (missing > 0) {
      const after = dir.length ? dir[Math.min(dir.length, needed) - 1].position : (all.length >= 2 ? all[all.length - 1].position : all.length) - 1;
      await tx
        .update(pages)
        .set({ position: sql`${pages.position} + ${missing}` })
        .where(and(eq(pages.issueId, issue.id), gt(pages.position, after)));
      await tx.insert(pages).values(
        Array.from({ length: missing }, (_, i) => ({
          orgId: user.org.id,
          issueId: issue.id,
          position: after + 1 + i,
          templateKey: "directory",
          section: "Directory",
          data: {},
          status: "draft" as const,
        })),
      );
    }
    // Number the pages' ranges in order.
    const now = (await tx.query.pages.findMany({ where: and(eq(pages.issueId, issue.id), eq(pages.templateKey, "directory")), orderBy: asc(pages.position) })).slice(0, needed);
    for (const [i, p] of now.entries()) {
      await tx
        .update(pages)
        .set({ data: { ...p.data, from: String(i * DIRECTORY_PER_PAGE + 1), count: String(DIRECTORY_PER_PAGE), title: p.data.title ?? "टेलीफोन डायरेक्टरी" }, updatedAt: new Date() })
        .where(eq(pages.id, p.id));
    }
    // Close any gaps left by removed pages.
    const ordered = await tx.query.pages.findMany({ where: eq(pages.issueId, issue.id), orderBy: asc(pages.position) });
    for (const [i, p] of ordered.entries()) if (p.position !== i) await tx.update(pages).set({ position: i }).where(eq(pages.id, p.id));
    revalidatePath(`/issues/${issue.id}`);
    refresh();
    return { pages: needed, added: Math.max(0, missing), removed: spare.length };
  });
}
