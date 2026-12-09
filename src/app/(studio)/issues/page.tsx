import Link from "next/link";
import { count, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { ISSUE_STATUS_LABELS, trashDaysLeft } from "@/lib/issue-state";
import { DeleteIssueTemplate, IssueRowActions } from "@/components/IssueActions";
import { plansFor } from "@/lib/issue-plans";
import { createIssue } from "../actions";
import { purgeExpiredTrash } from "../issue-actions";
import { Icon } from "@/components/Shell";

export const dynamic = "force-dynamic";

const VIEWS = { active: "Active", archive: "Archive", trash: "Trash" } as const;
type View = keyof typeof VIEWS;

export default async function IssuesPage(props: PageProps<"/issues">) {
  const user = await requireUser();
  const org = user.org;
  const sp = await props.searchParams;
  const view: View = sp.view === "archive" || sp.view === "trash" ? sp.view : "active";
  await purgeExpiredTrash(org.id);
  const all = await db
    .select({
      id: schema.issues.id,
      title: schema.issues.title,
      year: schema.issues.year,
      editionLabel: schema.issues.editionLabel,
      status: schema.issues.status,
      archivedAt: schema.issues.archivedAt,
      deletedAt: schema.issues.deletedAt,
      lockedAt: schema.issues.lockedAt,
      pageCount: count(schema.pages.id),
    })
    .from(schema.issues)
    .leftJoin(schema.pages, eq(schema.pages.issueId, schema.issues.id))
    .where(eq(schema.issues.orgId, org.id))
    .groupBy(schema.issues.id)
    .orderBy(desc(schema.issues.year));
  const inView = (r: (typeof all)[number]): View => (r.deletedAt ? "trash" : r.archivedAt ? "archive" : "active");
  const rows = all.filter((r) => inView(r) === view);
  const counts = Object.fromEntries((Object.keys(VIEWS) as View[]).map((v) => [v, all.filter((r) => inView(r) === v).length]));
  const builtIn = plansFor(org.slug);
  const saved = await db.query.issueTemplates.findMany({ where: eq(schema.issueTemplates.orgId, org.id), orderBy: desc(schema.issueTemplates.createdAt) });
  const perms = { manage: can(user.role, "issues.manage"), admin: can(user.role, "team.manage") };

  return (
    <div className="p-4 md:p-8 max-w-5xl">
      <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.66px] text-secondary"><Icon name="auto_stories" className="text-[14px]" />Issues & flatplan</div>
<h1 className="font-serif text-2xl md:text-3xl font-bold tracking-[-0.5px] text-primary">Issues</h1>
      <div className="mt-4 flex gap-1 text-sm">
        {(Object.keys(VIEWS) as View[]).map((v) => (
          <Link
            key={v}
            href={v === "active" ? "/issues" : `/issues?view=${v}`}
            className={`rounded px-3 py-1.5 ${v === view ? "bg-[#1b365d] text-white" : "bg-white border"}`}
          >
            {VIEWS[v]} ({counts[v]})
          </Link>
        ))}
      </div>
      {view === "trash" && <p className="mt-3 text-sm text-neutral-600">Issues in the trash are removed for good after 30 days.</p>}
      {view === "archive" && <p className="mt-3 text-sm text-neutral-600">Archived issues are read-only. You can still view and export them.</p>}
      <ul className="mt-4 divide-y card">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
            <div>
              {r.deletedAt ? (
                <div className="font-semibold text-neutral-500">{r.title} {r.year}</div>
              ) : (
                <Link href={`/issues/${r.id}`} className="font-semibold hover:underline">
                  {r.title} {r.year}
                </Link>
              )}
              <div className="text-sm text-neutral-500">
                {[r.editionLabel, `${Number(r.pageCount)} pages`, ISSUE_STATUS_LABELS[r.status]].filter(Boolean).join(" · ")}
                {r.lockedAt && <span className="ml-2 rounded bg-neutral-800 px-1.5 py-0.5 text-xs text-white">Locked</span>}
                {r.deletedAt && <span className="ml-2 text-rose-700">Removed for good in {trashDaysLeft(r.deletedAt)} days</span>}
              </div>
            </div>
            <IssueRowActions
              perms={perms}
              issue={{ id: r.id, title: r.title, year: r.year, status: r.status, archived: !!r.archivedAt, trashed: !!r.deletedAt, locked: !!r.lockedAt }}
            />
          </li>
        ))}
        {rows.length === 0 && <li className="px-5 py-4 text-neutral-500">{view === "active" ? "No issues yet." : `Nothing in ${VIEWS[view].toLowerCase()}.`}</li>}
      </ul>

      {view === "active" && can(user.role, "issues.manage") && (
      <form action={createIssue} className="mt-8 card p-5 grid gap-3 sm:grid-cols-4 items-end">
        <label className="sm:col-span-2 text-sm">
          Title
          <input name="title" required defaultValue="Treasure Ki Abhivyakti" className="mt-1 w-full rounded border px-3 py-2" />
        </label>
        <label className="text-sm">
          Year
          <input name="year" type="number" required defaultValue={new Date().getFullYear() + 1} className="mt-1 w-full rounded border px-3 py-2" />
        </label>
        <label className="text-sm">
          Edition
          <input name="editionLabel" placeholder="द्वितीय संस्करण" className="mt-1 w-full rounded border px-3 py-2" />
        </label>
        <label className="sm:col-span-4 text-sm">
          Start from
          <select name="plan" defaultValue="" className="mt-1 w-full rounded border px-3 py-2">
            <option value="">Blank: cover, contents, team and one story (4 pages)</option>
            <optgroup label="Issue templates">
              {builtIn.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.name}
                </option>
              ))}
              {saved.map((t) => (
                <option key={t.id} value={`saved:${t.id}`}>
                  {t.name} ({t.pages.length} pages)
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <button className="sm:col-span-4 justify-self-start rounded bg-primary-container px-4 py-2 text-white font-semibold">
          Create issue
        </button>
      </form>
      )}

      {view === "active" && can(user.role, "issues.manage") && (
        <section className="mt-6 card p-5" aria-label="Issue templates">
          <h2 className="flex items-center gap-2 text-base font-bold text-primary">
            <Icon name="library_books" className="text-[18px] text-secondary" />
            Issue templates
          </h2>
          <p className="mt-1 text-sm text-neutral-600">
            A whole page plan a new issue can start from. Save any issue as one with &quot;Save as issue template&quot; above.
          </p>
          <ul className="mt-3 divide-y text-sm">
            {builtIn.map((p) => (
              <li key={p.key} className="flex items-start justify-between gap-4 py-2">
                <div>
                  <div className="font-semibold">{p.name}</div>
                  <div className="text-neutral-600">{p.description}</div>
                </div>
                <span className="shrink-0 rounded-sm bg-surface-high px-1.5 py-0.5 text-[11px] font-bold text-ink-muted">Built-in · {p.pages.length} pages</span>
              </li>
            ))}
            {saved.map((t) => (
              <li key={t.id} className="flex items-start justify-between gap-4 py-2">
                <div>
                  <div className="font-semibold">{t.name}</div>
                  <div className="text-neutral-600">{t.description}</div>
                </div>
                <DeleteIssueTemplate id={t.id} name={t.name} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
