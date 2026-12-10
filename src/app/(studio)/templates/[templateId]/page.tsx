import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { readOnlyReason } from "@/lib/issue-state";
import { templateContext } from "@/lib/template-data";
import { formatNumber } from "@/lib/submissions";
import { TEMPLATES, templateByKey } from "@/templates";
import { TemplateBuilder } from "@/components/TemplateBuilder";

export const dynamic = "force-dynamic";

export default async function TemplateBuilderPage(props: PageProps<"/templates/[templateId]">) {
  const { templateId } = await props.params;
  const user = await requireUser();
  if (!can(user.role, "issues.manage")) return <div className="p-4 md:p-8 text-neutral-600">Only editors, designers and admins can manage templates.</div>;
  if (!/^[0-9a-f-]{36}$/i.test(templateId)) notFound();
  const tpl = await db.query.customTemplates.findFirst({
    where: and(eq(schema.customTemplates.id, templateId), eq(schema.customTemplates.orgId, user.org.id)),
  });
  if (!tpl) notFound();
  const { ctx, issue, pages } = await templateContext(user.org);

  // Recent entries with text, to try the template with.
  const items = await db.query.contentItems.findMany({
    where: and(eq(schema.contentItems.orgId, user.org.id), ne(schema.contentItems.status, "rejected")),
    orderBy: [desc(schema.contentItems.number)],
    limit: 30,
  });
  const assets = items.length
    ? await db.query.submissionAssets.findMany({
        where: inArray(
          schema.submissionAssets.contentId,
          items.map((i) => i.id),
        ),
        orderBy: [asc(schema.submissionAssets.createdAt)],
      })
    : [];
  const entries = items.map((i) => {
    const photo = assets.find((a) => a.contentId === i.id);
    return {
      id: i.id,
      label: `${formatNumber(i.number)} ${i.title}`,
      photoWidthPx: photo?.widthPx ?? null,
      content: { title: i.title, author: [i.authorName, i.unit].filter(Boolean).join(", "), body: i.body, photo: photo?.url },
    };
  });

  const canApply = !!issue && !readOnlyReason(issue);
  const applyPages = pages
    .filter((p) => !["cover", "contents", "ads"].includes(p.templateKey))
    .map((p) => ({
      id: p.id,
      label: `Page ${p.pageNumber} · ${p.title || templateByKey(p.templateKey).name}`,
      fromThis: false,
      locked: p.status === "locked",
    }));
  if (applyPages.length) {
    const linked = await db.query.pages.findMany({
      where: and(
        inArray(
          schema.pages.id,
          applyPages.map((p) => p.id),
        ),
        eq(schema.pages.customTemplateId, tpl.id),
      ),
      columns: { id: true },
    });
    for (const p of applyPages) p.fromThis = linked.some((l) => l.id === p.id);
  }

  return (
    <div className="p-4 md:p-8">
      <nav className="mb-3 text-sm text-neutral-500" aria-label="Breadcrumb">
        <Link href="/templates" className="hover:underline">Templates</Link> <span aria-hidden>›</span> <span>Builder</span>
        {tpl.archivedAt && <span className="ml-2 rounded bg-neutral-200 px-1.5 py-0.5 text-xs text-neutral-700">Archived</span>}
      </nav>
      <TemplateBuilder
        key={tpl.updatedAt.toISOString()}
        template={{
          id: tpl.id,
          name: tpl.name,
          description: tpl.description,
          section: tpl.section ?? "",
          kind: tpl.kind,
          baseKey: tpl.baseKey,
          data: tpl.data,
          boxes: tpl.boxes,
          freeBase: tpl.freeBase,
        }}
        ctx={ctx}
        baseOptions={TEMPLATES.filter((t) => !["cover", "ads"].includes(t.key)).map((t) => ({ key: t.key, name: t.name }))}
        entries={entries}
        pages={applyPages}
        issueTitle={issue ? `${issue.title} ${issue.year}` : null}
        canApply={canApply && !tpl.archivedAt}
      />
    </div>
  );
}
