import Link from "next/link";
import { and, desc, eq, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { ACTIVITY_KINDS } from "@/lib/activity";
import { restorableKinds } from "@/app/(studio)/activity-actions";
import { RestoreButton } from "@/components/ActivityTools";
import { Icon } from "@/components/Shell";

export const dynamic = "force-dynamic";

const TYPES = [
  { key: "", label: "Everything" },
  { key: "page", label: "Pages" },
  { key: "content", label: "Entries" },
  { key: "issue", label: "Issues" },
  { key: "member", label: "Members" },
] as const;

const dayFmt = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const timeFmt = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export default async function ActivityPage({ searchParams }: PageProps<"/activity">) {
  const user = await requireUser();
  if (!can(user.role, "pages.edit") && !can(user.role, "ads.manage"))
    return <div className="p-4 md:p-8 text-neutral-600">Your role can&apos;t see the activity log.</div>;
  const sp = await searchParams;
  const pick = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const type = TYPES.some((t) => t.key === pick("type")) ? pick("type") : "";
  const issueId = pick("issue");
  const person = pick("person");
  const entity = /^[0-9a-f-]{36}$/.test(pick("entity")) ? pick("entity") : "";
  const limit = Math.min(1000, Math.max(50, Number(pick("limit")) || 100));

  const where: SQL[] = [eq(schema.activity.orgId, user.org.id)];
  if (type) where.push(eq(schema.activity.entityType, type));
  if (issueId) where.push(eq(schema.activity.issueId, issueId));
  if (person) where.push(eq(schema.activity.userName, person));
  if (entity) where.push(eq(schema.activity.entityId, entity));

  const [rows, issues, people, canRestore] = await Promise.all([
    db.query.activity.findMany({ where: and(...where), orderBy: desc(schema.activity.createdAt), limit: limit + 1 }),
    db.query.issues.findMany({ where: eq(schema.issues.orgId, user.org.id), orderBy: desc(schema.issues.year) }),
    db.selectDistinct({ name: schema.activity.userName }).from(schema.activity).where(eq(schema.activity.orgId, user.org.id)),
    restorableKinds(),
  ]);
  const more = rows.length > limit;
  const list = rows.slice(0, limit);
  const days = new Map<string, typeof list>();
  for (const r of list) {
    const d = dayFmt.format(r.createdAt);
    days.set(d, [...(days.get(d) ?? []), r]);
  }
  const issueName = (id: string | null) => {
    const i = issues.find((x) => x.id === id);
    return i ? `${i.title} ${i.year}` : null;
  };
  const href = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ ...(type ? { type } : {}), ...(issueId ? { issue: issueId } : {}), ...(person ? { person } : {}), ...(entity ? { entity } : {}), ...patch });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/activity${p.size ? `?${p}` : ""}`;
  };
  const restorable = (r: (typeof list)[number]) => !!r.snapshot && !r.restoredAt && canRestore.includes(r.kind) && !!ACTIVITY_KINDS[r.kind]?.restore;
  const linkFor = (r: (typeof list)[number]) =>
    r.entityType === "page" && r.issueId && r.kind !== "page.delete"
      ? `/issues/${r.issueId}/pages/${r.entityId}`
      : r.entityType === "content"
        ? `/editorial?id=${r.entityId}`
        : r.entityType === "issue" && r.entityId
          ? `/issues/${r.entityId}`
          : r.entityType === "member"
            ? "/members"
            : r.entityType === "org"
              ? "/settings/brand"
              : null;

  return (
    <div className="max-w-5xl space-y-5 p-4 md:p-8">
      <div className="rounded-xl bg-gradient-to-br from-surface-low to-surface-mid p-5 md:p-6 shadow-[0px_1px_8px_0px_rgba(0,0,0,0.04)]">
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.66px] text-secondary"><Icon name="history" className="text-[14px]" />Activity log</div>
<h1 className="font-serif text-2xl md:text-3xl font-bold tracking-[-0.5px] text-primary">Activity log</h1>
        <p className="mt-1 text-sm text-neutral-600">Every change by the team. Page edits, deleted pages, edited entries and removed members can be put back.</p>
      </div>
      {entity && (
        <div className="flex items-center gap-3 rounded bg-sky-50 px-3 py-2 text-sm text-sky-900">
          Showing the history of one {list[0]?.entityType ?? "record"}.
          <Link href={href({ entity: "" })} className="underline">Show everything</Link>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <nav className="flex flex-wrap gap-1" aria-label="Type">
          {TYPES.map((t) => (
            <Link key={t.key} href={href({ type: t.key })} className={`rounded-full border px-3 py-1 ${type === t.key ? "border-[#1b365d] bg-[#1b365d] text-white" : "bg-white"}`}>
              {t.label}
            </Link>
          ))}
        </nav>
        <form action="/activity" className="flex flex-wrap gap-2">
          {type && <input type="hidden" name="type" value={type} />}
          <select name="issue" defaultValue={issueId} aria-label="Issue" className="rounded border px-2 py-1">
            <option value="">All issues</option>
            {issues.map((i) => (
              <option key={i.id} value={i.id}>{i.title} {i.year}</option>
            ))}
          </select>
          <select name="person" defaultValue={person} aria-label="Person" className="rounded border px-2 py-1">
            <option value="">Everyone</option>
            {people.map((p) => (
              <option key={p.name} value={p.name}>{p.name}</option>
            ))}
          </select>
          <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1">Filter</button>
        </form>
      </div>

      {list.length === 0 && <p className="card p-6 text-center text-sm text-neutral-500">Nothing logged yet.</p>}
      {[...days.entries()].map(([day, items]) => (
        <section key={day} aria-label={day}>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">{day}</h2>
          <ol className="divide-y card">
            {items.map((r) => {
              const link = linkFor(r);
              return (
                <li key={r.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-2.5 text-sm" aria-label={r.summary}>
                  <span className="w-16 shrink-0 tabular-nums text-neutral-500">{timeFmt.format(r.createdAt)}</span>
                  <div className="min-w-0 flex-1">
                    <div>
                      <span className="font-medium">{r.userName}</span> · {link ? <Link href={link} className="hover:underline">{r.summary}</Link> : r.summary}
                    </div>
                    <div className="text-xs text-neutral-500">
                      {ACTIVITY_KINDS[r.kind]?.label ?? r.kind}
                      {issueName(r.issueId) && !r.summary.includes(issueName(r.issueId)!) ? ` · ${issueName(r.issueId)}` : ""}
                      {r.restoredAt && ` · restored by ${r.restoredByName} at ${timeFmt.format(r.restoredAt)}`}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-xs">
                    {r.entityId && !entity && r.entityType !== "issue" && r.entityType !== "org" && (
                      <Link href={href({ entity: r.entityId, type: "", issue: "", person: "" })} className="text-neutral-600 underline">History</Link>
                    )}
                    {restorable(r) && <RestoreButton id={r.id} label={ACTIVITY_KINDS[r.kind].restore!} />}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      {more && (
        <Link href={href({ limit: String(limit + 200) })} className="inline-block rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5 text-sm">Show older</Link>
      )}
    </div>
  );
}
