import { NextResponse, type NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth";
import { renderOrigin } from "@/lib/render-token";
import { loadIssue } from "@/lib/issue-data";
import { renderChecks } from "@/lib/pdf";

export const runtime = "nodejs";
export const maxDuration = 300;

/** GET /api/issues/:id/preflight?mode=print|digital — renders every page and returns the layout, font and image checks. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/issues/[issueId]/preflight">) {
  const { issueId } = await ctx.params;
  let user;
  try {
    user = await requirePermission("export");
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 403 });
  }
  const loaded = await loadIssue(user.org.id, issueId);
  if (!loaded) return NextResponse.json({ error: "Issue not found" }, { status: 404 });
  const mode = req.nextUrl.searchParams.get("mode") === "digital" ? "digital" : "print";
  const checks = await renderChecks(renderOrigin(req.nextUrl.origin), loaded, mode);
  return NextResponse.json({
    checks: checks.map((c) => ({ ...c, group: "render", href: c.page ? `/issues/${issueId}/pages/${loaded.pages[c.page - 1]?.id}` : undefined })),
    ranAt: new Date().toISOString(),
  });
}
