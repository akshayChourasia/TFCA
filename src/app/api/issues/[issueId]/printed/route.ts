import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { privateDir } from "@/lib/uploads";

export const runtime = "nodejs";

/** The exact print PDF kept when the issue was locked. */
export async function GET(_req: Request, ctx: RouteContext<"/api/issues/[issueId]/printed">) {
  const { issueId } = await ctx.params;
  let user;
  try {
    user = await requirePermission("export");
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 403 });
  }
  const issue = await db.query.issues.findFirst({
    where: and(eq(schema.issues.id, issueId), eq(schema.issues.orgId, user.org.id)),
  });
  if (!issue?.printedPdf) return Response.json({ error: "No printed PDF kept for this issue" }, { status: 404 });
  const file = path.join(privateDir(), user.org.id, "printed", path.basename(issue.printedPdf));
  try {
    const body = await readFile(file);
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${user.org.shortName}-${issue.year}-as-printed.pdf"`,
      },
    });
  } catch {
    return Response.json({ error: "The kept file is missing" }, { status: 404 });
  }
}
