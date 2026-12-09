import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { loadPhotos } from "@/lib/photos";

export const runtime = "nodejs";

/** GET /api/photos?q= — photos for the page editor's picker. */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "pages.edit")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().toLowerCase();
  const photos = (await loadPhotos(user.org.id))
    .filter((p) => !q || [p.fileName, p.caption, p.credit, p.entry?.title, p.entry?.author, ...p.tags].some((x) => x?.toLowerCase().includes(q)))
    .slice(0, 120)
    .map((p) => ({ id: p.id, url: p.url, label: p.caption || p.entry?.title || p.fileName, widthPx: p.widthPx }));
  return NextResponse.json({ photos });
}
