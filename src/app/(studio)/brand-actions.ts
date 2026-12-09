"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { FONT_PAIRS, type BrandKit } from "@/lib/brand";
import { logActivity } from "@/lib/activity";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #8b1e2d");
const brandInput = z.object({
  name: z.string().trim().min(2, "Township name is required").max(120),
  shortName: z.string().trim().min(2, "Short name is required").max(20),
  masthead: z.array(z.string().trim().max(40)).length(3),
  tagline: z.string().trim().max(80),
  logoUrl: z.string().max(300).optional(),
  colors: z.object({ primary: hex, band: hex, accent: hex, text: hex }),
  fonts: z.enum(FONT_PAIRS.map((f) => f.key) as [string, ...string[]]),
});
export type BrandInput = z.input<typeof brandInput>;

/** Saves the township's look. The old look is kept in the activity log so it can be restored. */
export async function saveBrand(input: BrandInput) {
  const user = await requirePermission("team.manage");
  const v = brandInput.parse(input);
  if (!v.masthead[2]) throw new Error("The last masthead line (the big title) is required");
  if (v.logoUrl && !v.logoUrl.startsWith(`/uploads/${user.org.slug}/`)) throw new Error("Upload the logo here");
  const pair = FONT_PAIRS.find((f) => f.key === v.fonts)!;
  const brand: BrandKit = {
    masthead: v.masthead,
    tagline: v.tagline,
    ...(v.logoUrl ? { logoUrl: v.logoUrl } : {}),
    colors: v.colors,
    fonts: { body: pair.body, heading: pair.heading },
  };
  const before = user.org;
  await db.update(schema.organizations).set({ brand, name: v.name, shortName: v.shortName }).where(eq(schema.organizations.id, user.org.id));
  await logActivity(user, {
    kind: "brand.edit",
    summary: "Brand kit updated",
    entityType: "org",
    entityId: user.org.id,
    snapshot: { brand: before.brand, name: before.name, shortName: before.shortName },
    merge: true,
  });
  revalidatePath("/", "layout");
}
