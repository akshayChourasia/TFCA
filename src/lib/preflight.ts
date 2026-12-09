import "server-only";
import { and, count, eq, inArray, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import type { LoadedIssue } from "./issue-data";
import { directoryPagesNeeded } from "./members";
import { SLOT_LABELS, artworkDpi } from "./money";

export type CheckGroup = "pages" | "ads" | "content" | "directory" | "render";
export const CHECK_GROUPS: Record<CheckGroup, string> = {
  pages: "Pages and approvals",
  ads: "Ads and artwork",
  content: "Consent and sign-off",
  directory: "Telephone directory",
  render: "Layout, fonts and images",
};

export type Check = {
  group: CheckGroup;
  level: "error" | "warning";
  page: number | null;
  message: string;
  /** Where to fix it, inside the studio. */
  href?: string;
};

const SOLD = ["confirmed", "artwork_received", "artwork_approved", "paid"] as const;

/**
 * Fast checks from the stored data, run every time the export screen opens.
 * Errors stop the print PDF; warnings are shown but don't stop it.
 */
export async function preflightChecks(loaded: LoadedIssue): Promise<Check[]> {
  const { issue, pages, org } = loaded;
  const out: Check[] = [];
  const pageHref = (id: string) => `/issues/${issue.id}/pages/${id}`;
  const numberOf = (id: string | null) => pages.find((p) => p.id === id)?.pageNumber ?? null;

  // Pages
  const n = pages.length;
  if (n === 0) out.push({ group: "pages", level: "error", page: null, message: "The issue has no pages.", href: `/issues/${issue.id}` });
  else if (n % 4 !== 0) {
    const add = 4 - (n % 4);
    out.push({
      group: "pages",
      level: "error",
      page: null,
      message: `Saddle-stitch binding needs a multiple of 4 pages. The issue has ${n}; add ${add} (an ad, photo or notes page) or remove ${n % 4}.`,
      href: `/issues/${issue.id}`,
    });
  }
  for (const p of pages) {
    if (p.status !== "approved" && p.status !== "locked")
      out.push({ group: "pages", level: "warning", page: p.pageNumber, message: `"${p.title}" is not approved yet (${p.status.replace("_", " ")}).`, href: pageHref(p.id) });
  }

  // Ads
  const bookings = await db.query.adBookings.findMany({
    where: and(eq(schema.adBookings.issueId, issue.id), inArray(schema.adBookings.status, [...SOLD])),
  });
  const advertisers = bookings.length
    ? await db.query.advertisers.findMany({ where: inArray(schema.advertisers.id, [...new Set(bookings.map((b) => b.advertiserId))]) })
    : [];
  const nameOf = (id: string) => advertisers.find((a) => a.id === id)?.businessName ?? "An advertiser";
  for (const b of bookings) {
    const who = `${nameOf(b.advertiserId)} (${SLOT_LABELS[b.slot]})`;
    const page = numberOf(b.pageId);
    const href = `/issues/${issue.id}/ads`;
    if (!b.pageId) out.push({ group: "ads", level: "error", page: null, message: `${who} is sold but not placed on a page.`, href });
    if (!b.artworkUrl) out.push({ group: "ads", level: "error", page, message: `${who} has no artwork yet.`, href });
    else {
      const dpi = artworkDpi(b.slot, b.artworkWidthPx);
      if (dpi !== null && dpi < 300)
        out.push({ group: "ads", level: dpi < 200 ? "error" : "warning", page, message: `${who} artwork is ${dpi} dpi; print needs 300. Ask for a larger file.`, href });
      if (b.proofDecision === "changes") out.push({ group: "ads", level: "error", page, message: `${who} asked for changes on the proof.`, href: "/advertisers" });
      else if (b.proofDecision !== "approved" && b.status !== "artwork_approved" && b.status !== "paid")
        out.push({ group: "ads", level: "warning", page, message: `${who} hasn't approved a proof.`, href: "/advertisers" });
    }
  }
  for (const p of pages.filter((p) => p.templateKey === "ads")) {
    const slots = (Array.isArray(p.data.slots) ? p.data.slots : []) as { advertiser?: string; artwork?: string; bookingId?: string }[];
    // Booked slots are covered by the booking checks above.
    const open = slots.filter((s) => !s.artwork && !s.bookingId);
    const named = open.filter((s) => s.advertiser).map((s) => s.advertiser);
    const empty = (slots.length ? open.length : 1) - named.length;
    if (named.length)
      out.push({ group: "ads", level: "error", page: p.pageNumber, message: `No artwork for ${named.join(", ")}. Book it in Ads so the artwork flows in.`, href: `/issues/${issue.id}/ads` });
    if (empty > 0)
      out.push({ group: "ads", level: "warning", page: p.pageNumber, message: `${empty} empty ad space${empty > 1 ? "s" : ""}. Sell it, or use a house ad.`, href: pageHref(p.id) });
  }

  // Content consent and sign-off
  const placed = await db.query.contentItems.findMany({
    where: and(eq(schema.contentItems.orgId, org.id), inArray(schema.contentItems.pageId, pages.length ? pages.map((p) => p.id) : ["00000000-0000-0000-0000-000000000000"])),
  });
  for (const c of placed) {
    const page = numberOf(c.pageId);
    const href = `/editorial?id=${c.id}`;
    if (!c.consent) out.push({ group: "content", level: "error", page, message: `"${c.title}"${c.authorName ? ` by ${c.authorName}` : ""} is placed without the resident's consent to print.`, href });
    else if (!c.signoff?.facts || !c.signoff?.photo) out.push({ group: "content", level: "warning", page, message: `"${c.title}" is missing editorial sign-off (facts or photos).`, href });
  }

  // Directory
  const [{ n: printing }] = await db
    .select({ n: count() })
    .from(schema.members)
    .where(and(eq(schema.members.orgId, org.id), eq(schema.members.showInDirectory, true)));
  const dirPages = pages.filter((p) => p.templateKey === "directory").length;
  const needed = directoryPagesNeeded(Number(printing));
  if (dirPages && dirPages !== needed)
    out.push({ group: "directory", level: "warning", page: null, message: `The directory has ${dirPages} page${dirPages === 1 ? "" : "s"} but ${printing} residents need ${needed}. Some residents would be left out.`, href: "/members" });
  const [{ n: noConsent }] = await db
    .select({ n: count() })
    .from(schema.members)
    .where(and(eq(schema.members.orgId, org.id), eq(schema.members.showInDirectory, true), eq(schema.members.consentSource, "import"), ne(schema.members.name, "")));
  if (dirPages && Number(noConsent) > 0)
    out.push({ group: "directory", level: "warning", page: null, message: `${noConsent} residents' consent came only from an imported list. Consider sending self-update links.`, href: "/members" });

  return out;
}

export const blocking = (checks: Check[]) => checks.some((c) => c.level === "error");
