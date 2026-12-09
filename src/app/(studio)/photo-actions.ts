"use server";

import { unlink } from "node:fs/promises";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { loadPhotos } from "@/lib/photos";
import { uploadDir } from "@/lib/uploads";
import { logActivity } from "@/lib/activity";

const { mediaAssets } = schema;

async function ownedPhoto(id: string) {
  const user = await requirePermission("pages.edit");
  const photo = await db.query.mediaAssets.findFirst({ where: and(eq(mediaAssets.id, id), eq(mediaAssets.orgId, user.org.id)) });
  if (!photo) throw new Error("Photo not found");
  return { user, photo };
}

export async function updatePhoto(id: string, input: { caption: string; credit: string; tags: string }) {
  const { photo } = await ownedPhoto(id);
  const v = z.object({ caption: z.string().trim().max(300), credit: z.string().trim().max(120), tags: z.string().max(300) }).parse(input);
  const tags = [...new Set(v.tags.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 20);
  await db.update(mediaAssets).set({ caption: v.caption || null, credit: v.credit || null, tags }).where(eq(mediaAssets.id, photo.id));
  revalidatePath("/photos");
}

/** Deletes a team upload that isn't used anywhere, file included. */
export async function deletePhoto(id: string) {
  const { user, photo } = await ownedPhoto(id);
  const used = (await loadPhotos(user.org.id)).find((p) => p.id === photo.id)?.usedOn ?? [];
  if (used.length) throw new Error(`This photo is used on ${used.map((u) => u.label).join(", ")}. Remove it there first.`);
  await db.delete(mediaAssets).where(eq(mediaAssets.id, photo.id));
  const prefix = `/uploads/${user.org.slug}/`;
  if (photo.url.startsWith(prefix)) {
    const file = path.basename(photo.url);
    await unlink(path.join(uploadDir(), user.org.slug, file)).catch(() => undefined);
  }
  await logActivity(user, { kind: "photo.delete", summary: `Photo “${photo.fileName}” deleted`, entityType: "photo", entityId: photo.id });
  revalidatePath("/photos");
}
