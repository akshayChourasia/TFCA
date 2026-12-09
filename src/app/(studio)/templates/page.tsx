import Link from "next/link";
import { and, count, desc, eq, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { templateContext } from "@/lib/template-data";
import { readOnlyReason } from "@/lib/issue-state";
import { TEMPLATES, templateByKey } from "@/templates";
import { PageThumb } from "@/components/PageThumb";
import { NewTemplateForm, StartFromBuiltIn, TemplateCardActions } from "@/components/TemplateTools";
import { Icon } from "@/components/Shell";

export const dynamic = "force-dynamic";

const VIEWS = [
  { key: "all", label: "All" },
  { key: "custom", label: "Your templates" },
  { key: "builtin", label: "Built-in" },
  { key: "archived", label: "Archived" },
] as const;

export default async function TemplatesPage({ searchParams }: PageProps<"/templates">) {
  const user = await requireUser();
  if (!can(user.role, "issues.manage")) return <div className="p-4 md:p-8 text-neutral-600">Only editors, designers and admins can manage templates.</div>;
  const sp = await searchParams;
  const view = VIEWS.some((v) => v.key === sp.view) ? (sp.view as (typeof VIEWS)[number]["key"]) : "all";
  const section = typeof sp.section === "string" ? sp.section : "";
  const org = user.org;

  const [custom, usage, { ctx, issue }] = await Promise.all([
    db.query.customTemplates.findMany({ where: eq(schema.customTemplates.orgId, org.id), orderBy: [desc(schema.customTemplates.updatedAt)] }),
    db
      .select({ id: schema.pages.customTemplateId, n: count() })
      .from(schema.pages)
      .where(and(eq(schema.pages.orgId, org.id), isNotNull(schema.pages.customTemplateId)))
      .groupBy(schema.pages.customTemplateId),
    templateContext(org),
  ]);
  const usedOn = (id: string) => usage.find((u) => u.id === id)?.n ?? 0;
  const addTo = issue && !readOnlyReason(issue) ? { id: issue.id, title: `${issue.year}` } : null;

  const sections = [...new Set([...custom.map((c) => c.section), ...TEMPLATES.map((t) => t.defaultSection ?? null)].filter((s): s is string => !!s))].sort();
  const inSection = (s: string | null | undefined) => !section || s === section;
  const customShown = custom.filter((c) => (view === "archived" ? c.archivedAt : !c.archivedAt) && inSection(c.section) && view !== "builtin");
  const builtinShown = view === "all" || view === "builtin" ? TEMPLATES.filter((t) => inSection(t.defaultSection)) : [];
  const link = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ ...(view !== "all" ? { view } : {}), ...(section ? { section } : {}), ...patch });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    const s = p.toString();
    return s ? `/templates?${s}` : "/templates";
  };

  return (
    <div className="p-4 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl bg-gradient-to-br from-surface-low to-surface-mid p-5 md:p-6 shadow-[0px_1px_8px_0px_rgba(0,0,0,0.04)]">
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.66px] text-secondary"><Icon name="dashboard_customize" className="text-[14px]" />Page editor & template studio</div>
<h1 className="font-serif text-2xl md:text-3xl font-bold tracking-[-0.5px] text-primary">Templates</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Page designs for your magazine. Build your own, save any page as a template, and apply one to many pages at once.
          </p>
        </div>
        <NewTemplateForm sections={sections} />
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-4 border-b text-sm">
        <nav className="flex gap-1" aria-label="Template views">
          {VIEWS.map((v) => (
            <Link key={v.key} href={link({ view: v.key === "all" ? "" : v.key })} className={`px-3 py-2 ${view === v.key ? "border-b-2 border-[#1b365d] font-semibold" : "text-neutral-600"}`}>
              {v.label}
              {v.key === "custom" ? ` (${custom.filter((c) => !c.archivedAt).length})` : v.key === "archived" ? ` (${custom.filter((c) => c.archivedAt).length})` : ""}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex flex-wrap gap-1 pb-1.5">
          <Link href={link({ section: "" })} className={`rounded-full border px-2.5 py-0.5 text-xs ${!section ? "border-[#1b365d] bg-[#1b365d] text-white" : "bg-white"}`}>
            Any section
          </Link>
          {sections.map((s) => (
            <Link key={s} href={link({ section: s })} className={`rounded-full border px-2.5 py-0.5 text-xs ${section === s ? "border-[#1b365d] bg-[#1b365d] text-white" : "bg-white"}`}>
              {s}
            </Link>
          ))}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-4">
        {customShown.map((t) => (
          <article key={t.id} className="flex flex-col card p-3" aria-label={t.name}>
            <Link href={`/templates/${t.id}`} className="mx-auto block">
              <PageThumb
                widthPx={180}
                ctx={ctx}
                page={{
                  templateKey: t.baseKey,
                  section: t.section,
                  mode: t.kind === "layout" ? "free" : "template",
                  data: t.kind === "layout" ? { __freeBase: t.freeBase } : t.data,
                  boxes: t.kind === "layout" ? t.boxes : null,
                }}
              />
            </Link>
            <div className="mt-3 flex-1">
              <div className="flex items-start justify-between gap-2">
                <Link href={`/templates/${t.id}`} className="font-semibold hover:underline">{t.name}</Link>
                <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[11px] text-sky-800">{t.kind === "layout" ? "Layout" : "Preset"}</span>
              </div>
              <div className="text-xs text-neutral-500">
                {[t.section, `${t.kind === "layout" ? `${t.boxes.filter((b) => b.slot).length} slots` : `Based on ${templateByKey(t.baseKey).name}`}`, `used on ${usedOn(t.id)} page${usedOn(t.id) === 1 ? "" : "s"}`]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
              {t.description && <p className="mt-1 text-xs text-neutral-600">{t.description}</p>}
            </div>
            <div className="mt-3 border-t pt-2">
              <TemplateCardActions id={t.id} name={t.name} archived={!!t.archivedAt} issue={addTo} />
            </div>
          </article>
        ))}
        {builtinShown.map((t) => (
          <article key={t.key} className="flex flex-col rounded-lg border border-dashed bg-white p-3" aria-label={`Built-in: ${t.name}`}>
            <div className="mx-auto">
              <PageThumb widthPx={180} ctx={ctx} page={{ templateKey: t.key, section: null, mode: "template", data: {}, boxes: null }} />
            </div>
            <div className="mt-3 flex-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold">{t.name}</span>
                <span className="shrink-0 rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] text-neutral-600">Built-in</span>
              </div>
              <p className="mt-1 text-xs text-neutral-600">{t.description}</p>
            </div>
            <div className="mt-3 border-t pt-2">
              <StartFromBuiltIn baseKey={t.key} name={t.name} section={t.defaultSection ?? null} />
            </div>
          </article>
        ))}
      </div>
      {customShown.length + builtinShown.length === 0 && (
        <div className="mt-6 rounded-lg border border-dashed bg-white p-4 md:p-8 text-center text-sm text-neutral-500">
          {view === "archived" ? "No archived templates." : "No templates here yet. Create one, or open any page and use Save as template."}
        </div>
      )}
    </div>
  );
}
