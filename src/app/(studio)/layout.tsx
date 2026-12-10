import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { ROLE_LABELS, can } from "@/lib/roles";
import { readOnlyReason } from "@/lib/issue-state";
import { dueLabel, todayIST } from "@/lib/deadlines";
import { logout } from "@/app/auth-actions";
import { Tour, TourButton } from "@/components/Tour";
import { MobileNav, Sidebar, StatusStrip, TopBar, type NavItem, type ShellIssue } from "@/components/Shell";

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

  const first = issues[0];
  const editor = can(user.role, "pages.edit");
  const nav: NavItem[] = [
    { label: "Issues & Flatplan", icon: "auto_stories", href: "/issues" },
    { label: "Submissions & Intake", icon: "move_to_inbox", href: editor ? "/submissions" : null },
    { label: "Editorial & Proofreading", icon: "edit_note", href: editor ? "/editorial" : null },
    ...(can(user.role, "issues.manage") ? [{ label: "Page Editor & Templates", icon: "dashboard_customize", href: "/templates" }] : []),
    ...(can(user.role, "ads.manage") ? [{ label: "Advertisers & CRM", icon: "campaign", href: "/advertisers" }] : []),
    ...(can(user.role, "members.manage") ? [{ label: "Members & Directory", icon: "groups", href: "/members" }] : []),
    ...(can(user.role, "export") ? [{ label: "Preflight & Press Export", icon: "print", href: first ? `/issues/${first.id}/export` : null }] : []),
    ...(can(user.role, "team.manage") ? [{ label: "Settings & Brand Kit", icon: "settings", href: "/settings/brand" }] : []),
    { label: "Deadlines", icon: "event", href: first ? `/issues/${first.id}/schedule` : null, more: true },
    ...(editor ? [{ label: "Photo library", icon: "photo_library", href: "/photos", more: true }] : []),
    ...(can(user.role, "budget.manage") ? [{ label: "Budget & printing", icon: "payments", href: first ? `/issues/${first.id}/budget` : null, more: true }] : []),
    ...(can(user.role, "team.manage")
      ? [
          { label: "Team & logins", icon: "badge", href: "/team", more: true },
          { label: "Data export", icon: "download", href: "/settings/export", more: true },
        ]
      : []),
    ...(editor || can(user.role, "ads.manage") ? [{ label: "Activity log", icon: "history", href: "/activity", more: true }] : []),
  ];

  const menuItem = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-surface-low";
  const brandCard = (
    <Link href={can(user.role, "team.manage") ? "/settings/brand" : "/issues"} className="mx-2 flex items-center gap-2 rounded-lg bg-surface-mid p-2 hover:bg-surface-high">
      <span className="flex size-8 items-center justify-center rounded bg-surface-highest font-serif text-sm font-bold text-primary">अ</span>
      <span className="leading-tight">
        <span className="block text-sm font-bold text-primary">{user.org.name}</span>
        <span className="block text-[11px] font-bold text-ink-muted">Noto Serif Devanagari · Mukta</span>
      </span>
    </Link>
  );
  return (
    <div className="min-h-screen flex bg-surface">
      <aside className="print:hidden hidden lg:flex w-72 shrink-0 bg-surface-low shadow-[0px_1px_8px_0px_rgba(0,0,0,0.04)] flex-col gap-4 sticky top-0 h-screen overflow-y-auto py-4">
        <div className="flex items-center justify-between px-4">
          <span className="text-xs font-bold uppercase tracking-[0.6px] text-ink-muted">Editorial desk</span>
          <span className="rounded-sm bg-surface-high px-1.5 py-0.5 text-[11px] font-bold text-ink-muted">{ROLE_LABELS[user.role]}</span>
        </div>
        <Sidebar items={nav} />
        <div className="mt-auto">{brandCard}</div>
      </aside>
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="contents print:hidden">
          <TopBar
            issues={issues}
            canExport={can(user.role, "export")}
            orgName={user.org.name}
            user={{ name: user.name, role: ROLE_LABELS[user.role] }}
            mobileNav={<MobileNav items={nav} role={ROLE_LABELS[user.role]} footer={brandCard} />}
            menu={
              <>
                <TourButton className={menuItem} />
                <Link href="/account" className={menuItem}>Change password</Link>
                <form action={logout}>
                  <button className={menuItem}>Log out</button>
                </form>
              </>
            }
          />
        </div>
        <main className="flex-1 min-w-0">{children}</main>
        <div className="contents print:hidden">
          <StatusStrip issues={issues} />
        </div>
        <Tour />
      </div>
    </div>
  );
}
