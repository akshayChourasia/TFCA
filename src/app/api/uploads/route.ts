import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { db, schema } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { uploadDir } from "@/lib/uploads";
import { imageSize } from "@/lib/image-size";

export const runtime = "nodejs";

const ALLOWED = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

/**
 * Stores an uploaded image and records it in the media library.
 * Files go to UPLOAD_DIR (see src/lib/uploads.ts) and are served at /uploads/....
 */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword || !(can(user.role, "pages.edit") || can(user.role, "ads.manage"))) {
    return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  }
  const org = user.org;
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file" }, { status: 400 });
  const ext = ALLOWED.get(file.type);
  if (!ext) return NextResponse.json({ error: "Use a JPG, PNG or WebP image" }, { status: 400 });
  if (file.size > 40 * 1024 * 1024) return NextResponse.json({ error: "Image is larger than 40 MB" }, { status: 400 });

  const name = `${randomUUID()}.${ext}`;
  const dir = path.join(uploadDir(), org.slug);
  await mkdir(dir, { recursive: true });
  const buf = Buffer.from(await file.arrayBuffer());
  await writeFile(path.join(dir, name), buf);
  const url = `/uploads/${org.slug}/${name}`;
  const size = imageSize(buf);
  await db.insert(schema.mediaAssets).values({ orgId: org.id, url, fileName: file.name, widthPx: size?.width ?? null, heightPx: size?.height ?? null, uploadedById: user.id });
  return NextResponse.json({ url, widthPx: size?.width ?? null, heightPx: size?.height ?? null });
}
