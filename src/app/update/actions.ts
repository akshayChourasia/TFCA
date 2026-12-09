"use server";

import { and, eq, gt } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";

const { members } = schema;

const hits = new Map<string, number[]>();
function limited(token: string) {
  const now = Date.now();
  const recent = (hits.get(token) ?? []).filter((t) => now - t < 3600_000);
  recent.push(now);
  hits.set(token, recent);
  return recent.length > 10;
}

const opt = (max: number) => z.string().trim().max(max).transform((v) => v || null);
const phone = z
  .string()
  .trim()
  .max(20)
  .transform((v) => (v ? v.replace(/[^\d+]/g, "") : null))
  .refine((v) => !v || v.replace(/\D/g, "").length >= 10, "Mobile number looks too short / मोबाइल नंबर छोटा है");

const selfInput = z.object({
  name: z.string().trim().min(2, "Please type your name / नाम लिखें").max(120),
  nameHi: opt(120),
  household: opt(300),
  phone,
  email: opt(200).refine((v) => !v || /^\S+@\S+\.\S+$/.test(v), "Email looks wrong"),
  emergencyName: opt(120),
  emergencyPhone: phone,
  showInDirectory: z.boolean(),
});
export type SelfUpdateInput = z.input<typeof selfInput>;

/** A resident's own update from their private link. No login: the link is the key. */
export async function updateSelf(token: string, input: SelfUpdateInput) {
  const t = z.string().min(20).max(64).parse(token);
  if (limited(t)) throw new Error("Too many tries. Please wait a while and try again.");
  const v = selfInput.parse(input);
  const m = await db.query.members.findFirst({ where: and(eq(members.updateToken, t), gt(members.updateTokenExpiresAt, new Date())) });
  if (!m) throw new Error("This link has expired. Please ask the magazine team for a new one.");
  const now = new Date();
  await db
    .update(members)
    .set({
      ...v,
      selfUpdatedAt: now,
      updatedAt: now,
      // Every answer from the resident is a fresh consent record, yes or no.
      consentAt: now,
      consentSource: "self",
    })
    .where(eq(members.id, m.id));
  revalidatePath(`/update/${t}`);
  revalidatePath("/members");
}
