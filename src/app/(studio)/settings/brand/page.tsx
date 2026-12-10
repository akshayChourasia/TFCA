import { and, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { loadIssue } from "@/lib/issue-data";
import { FONT_PAIRS } from "@/lib/brand";
import { BrandEditor } from "@/components/BrandEditor";
import { Icon } from "@/components/Shell";

export const dynamic = "force-dynamic";

export default async function BrandPage() {
  const user = await requireUser();
  if (!can(user.role, "team.manage")) return <div className="p-4 md:p-8 text-neutral-600">Only admins can change the brand kit.</div>;
  const org = user.org;
  const issue = await db.query.issues.findFirst({
    where: and(eq(schema.issues.orgId, org.id), isNull(schema.issues.deletedAt)),
    orderBy: [desc(schema.issues.year), desc(schema.issues.createdAt)],
  });
  const loaded = issue ? await loadIssue(org.id, issue.id) : null;
  const samples = loaded
    ? [loaded.pages.find((p) => p.templateKey === "cover"), loaded.pages.find((p) => ["article", "story"].includes(p.templateKey))].filter((p): p is NonNullable<typeof p> => !!p)
    : [];
  const fonts = FONT_PAIRS.find((f) => f.body === org.brand.fonts.body && f.heading === org.brand.fonts.heading)?.key ?? "classic";
  return (
    <div className="space-y-5 p-4 md:p-8">
      <div className="rounded-xl bg-gradient-to-br from-surface-low to-surface-mid p-5 md:p-6 shadow-[0px_1px_8px_0px_rgba(0,0,0,0.04)]">
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.66px] text-secondary"><Icon name="palette" className="text-[14px]" />Settings & brand kit</div>
<h1 className="font-serif text-2xl md:text-3xl font-bold tracking-[-0.5px] text-primary">Brand kit</h1>
        <p className="mt-1 text-sm text-neutral-600">The township&apos;s masthead, colours and fonts, used on every page, the web reader and invoices. Changes show on all issues that aren&apos;t locked.</p>
      </div>
      <BrandEditor
        initial={{
          name: org.name,
          shortName: org.shortName,
          masthead: [0, 1, 2].map((i) => org.brand.masthead[i] ?? ""),
          tagline: org.brand.tagline,
          logoUrl: org.brand.logoUrl ?? "",
          colors: org.brand.colors,
          fonts,
        }}
        samples={samples.map((p) => ({ page: p, pageNumber: p.pageNumber }))}
        ctx={loaded ? { ...loaded.ctx } : null}
      />
    </div>
  );
}
