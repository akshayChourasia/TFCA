import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { ROLE_LABELS, can } from "@/lib/roles";
import { readOnlyReason } from "@/lib/issue-state";
import { dueLabel, todayIST } from "@/lib/deadlines";
import { logout } from "@/app/auth-actions";
import { Sidebar, StatusStrip, TopBar, type NavItem, type ShellIssue } from "@/components/Shell";

export default async function StudioLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  if (user.mustChangePassword) redirect("/account?first=1");

  const rows = await db
    .select({
      id: schema.issues.id,
      title: schema.issues.title,
      year: schema.issues.year,
      status: schema.issues.status,
      archivedAt: schema.issues.archivedAt,
      deletedAt: schema.issues.deletedAt,
      lockedAt: schema.issues.lockedAt,
      pageCount: count(schema.pages.id),
    })
    .from(schema.issues)
    .leftJoin(schema.pages, eq(schema.pages.issueId, schema.issues.id))
    .where(and(eq(schema.issues.orgId, user.org.id), isNull(schema.issues.deletedAt)))
    .groupBy(schema.issues.id)
    .orderBy(desc(schema.issues.year), desc(schema.issues.createdAt));
  // Active issues first in the switcher; archived ones stay reachable after them.
  const open = rows.length
    ? await db.query.deadlines.findMany({
        where: and(inArray(schema.deadlines.issueId, rows.map((r) => r.id)), isNull(schema.deadlines.doneAt)),
        orderBy: asc(schema.deadlines.dueOn),
      })
    : [];
  const today = todayIST();
  const nextOf = (id: string) => {
    const d = open.find((x) => x.issueId === id);
    if (!d) return null;
    const l = dueLabel(d.dueOn, today, false);
    return { title: d.title, label: l.text, tone: l.tone };
  };
  const issues: ShellIssue[] = [...rows.filter((r) => !r.archivedAt), ...rows.filter((r) => r.archivedAt)].map((r) => ({
    id: r.id,
    title: r.title,
    year: r.year,
    status: r.status,
    pageCount: Number(r.pageCount),
    readOnly: r.lockedAt ? "Locked after printing" : r.archivedAt ? "Archived" : readOnlyReason(r) ? "Read only" : null,
    next: r.archivedAt || r.lockedAt ? null : nextOf(r.id),
  }));

  const nav: NavItem[] = [
    { group: "Production", label: "Issues & flatplan", href: "/issues" },
    { group: "Production", label: "Templates", href: can(user.role, "issues.manage") ? "/templates" : null },
    { group: "Production", label: "Deadlines", href: issues[0] ? `/issues/${issues[0].id}/schedule` : null },
    { group: "Content & community", label: "Submissions", href: can(user.role, "pages.edit") ? "/submissions" : null },
    { group: "Content & community", label: "Editorial desk", href: can(user.role, "pages.edit") ? "/editorial" : null },
    { group: "Content & community", label: "Photo library", href: can(user.role, "pages.edit") ? "/photos" : null },
    { group: "Content & community", label: "Members & directory", href: can(user.role, "members.manage") ? "/members" : null },
    ...(can(user.role, "ads.manage") ? [{ group: "Publishing", label: "Advertisers & CRM", href: "/advertisers" }] : []),
    ...(can(user.role, "budget.manage") ? [{ group: "Publishing", label: "Budget & printing", href: issues[0] ? `/issues/${issues[0].id}/budget` : null }] : []),
    { group: "Publishing", label: "Preflight & export", href: issues[0] && can(user.role, "export") ? `/issues/${issues[0].id}/export` : null },
    ...(can(user.role, "team.manage")
      ? [
          { group: "Settings", label: "Team & logins", href: "/team" },
          { group: "Settings", label: "Brand kit", href: "/settings/brand" },
          { group: "Settings", label: "Data export", href: "/settings/export" },
        ]
      : []),
    ...(can(user.role, "pages.edit") || can(user.role, "ads.manage") ? [{ group: "Settings", label: "Activity log", href: "/activity" }] : []),
  ];

  return (
    <div className="min-h-screen flex">
      <aside className="print:hidden w-60 shrink-0 bg-[#1d2b4f] text-white flex flex-col sticky top-0 h-screen overflow-y-auto">
        <Sidebar items={nav} orgName={user.org.name} />
        <div className="mt-auto border-t border-white/10 p-4 text-sm">
          <div className="font-semibold">{user.name}</div>
          <div className="text-white/60">{ROLE_LABELS[user.role]}</div>
          <div className="mt-2 flex gap-3">
            <Link href="/account" className="text-white/80 hover:underline">Password</Link>
            <form action={logout}>
              <button className="text-white/80 hover:underline">Log out</button>
            </form>
          </div>
        </div>
      </aside>
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="contents print:hidden">
          <TopBar issues={issues} canExport={can(user.role, "export")} />
        </div>
        <main className="flex-1 min-w-0">{children}</main>
        <div className="contents print:hidden">
          <StatusStrip issues={issues} />
        </div>
      </div>
    </div>
  );
}
