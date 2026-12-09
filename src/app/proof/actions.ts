"use server";

import { and, eq, gt } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";

const { adBookings } = schema;

// A few answers per link per hour is plenty; this stops a script hammering a link.
const hits = new Map<string, number[]>();
function limited(token: string) {
  const now = Date.now();
  const recent = (hits.get(token) ?? []).filter((t) => now - t < 3600_000);
  recent.push(now);
  hits.set(token, recent);
  return recent.length > 10;
}

/** The advertiser's answer on their proof link. No login: the link itself is the key. */
export async function respondToProof(token: string, input: { decision: "approved" | "changes"; name: string; comment: string }) {
  const t = z.string().min(20).max(64).parse(token);
  if (limited(t)) throw new Error("Too many tries. Please wait a while and try again.");
  const v = z
    .object({
      decision: z.enum(["approved", "changes"]),
      name: z.string().trim().min(2, "Please type your name").max(80),
      comment: z.string().trim().max(1000),
    })
    .refine((x) => x.decision === "approved" || x.comment.length > 0, { message: "Tell us what to change", path: ["comment"] })
    .parse(input);
  const booking = await db.query.adBookings.findFirst({
    where: and(eq(adBookings.proofToken, t), gt(adBookings.proofExpiresAt, new Date())),
  });
  if (!booking) throw new Error("This proof link has expired. Please ask the magazine team for a new one.");
  if (booking.status === "cancelled") throw new Error("This booking was cancelled.");
  await db
    .update(adBookings)
    .set({
      proofDecision: v.decision,
      proofDecidedAt: new Date(),
      proofByName: v.name,
      proofComment: v.comment || null,
      ...(v.decision === "approved" && ["confirmed", "artwork_received"].includes(booking.status) ? { status: "artwork_approved" as const } : {}),
    })
    .where(eq(adBookings.id, booking.id));
  revalidatePath(`/proof/${t}`);
  revalidatePath("/advertisers");
  revalidatePath(`/issues/${booking.issueId}/ads`);
}
