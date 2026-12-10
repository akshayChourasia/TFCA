import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { DEADLINE_KINDS, addDays, dueLabel, todayIST } from "@/lib/deadlines";
import { AddDeadlineForm, DeadlineRow, UsualScheduleForm, type DeadlineView } from "@/components/DeadlineTools";
import { Icon } from "@/components/Shell";

export const dynamic = "force-dynamic";

export default async function SchedulePage(props: PageProps<"/issues/[issueId]/schedule">) {
  const { issueId } = await props.params;
  const user = await requireUser();
  const issue = await db.query.issues.findFirst({ where: and(eq(schema.issues.id, issueId), eq(schema.issues.orgId, user.org.id)) });
  if (!issue || issue.deletedAt) notFound();
  const [rows, team] = await Promise.all([
    db.query.deadlines.findMany({ where: eq(schema.deadlines.issueId, issue.id), orderBy: [asc(schema.deadlines.dueOn), asc(schema.deadlines.createdAt)] }),
    db.query.teamUsers.findMany({ where: and(eq(schema.teamUsers.orgId, user.org.id), eq(schema.teamUsers.active, true)), orderBy: asc(schema.teamUsers.name) }),
  ]);
  const today = todayIST();
  const canEdit = can(user.role, "issues.manage");
  const list: DeadlineView[] = rows.map((d) => {
    const owner = team.find((t) => t.id === d.ownerId);
    return {
      id: d.id,
      title: d.title,
      kind: d.kind,
      dueOn: d.dueOn,
      ownerId: d.ownerId,
      ownerName: owner?.name ?? null,
      ownerPhone: owner?.phone ?? null,
      notes: d.notes,
      done: !!d.doneAt,
      doneBy: d.doneByName,
      reminded: d.remindedAt ? d.remindedAt.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) : null,
      label: dueLabel(d.dueOn, today, !!d.doneAt),
    };
  });
  const open = list.filter((d) => !d.done);
  const overdue = open.filter((d) => d.label.tone === "overdue").length;
  const soon = open.filter((d) => d.label.tone === "soon").length;
  const delivery = rows.find((d) => d.kind === "delivery")?.dueOn;

  return (
    <div className="max-w-4xl space-y-6 p-4 md:p-8">
      <div className="rounded-xl bg-gradient-to-br from-surface-low to-surface-mid p-5 md:p-6 shadow-[0px_1px_8px_0px_rgba(0,0,0,0.04)]">
        <Link href={`/issues/${issue.id}`} className="text-sm text-neutral-500 hover:underline">← Flatplan</Link>
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.66px] text-secondary"><Icon name="event" className="text-[14px]" />Deadlines</div>
<h1 className="mt-1 font-serif text-2xl md:text-3xl font-bold tracking-[-0.5px] text-primary">Deadlines · {issue.title} {issue.year}</h1>
        <p className="mt-1 text-sm text-neutral-600" role="status">
          {list.length === 0
            ? "No deadlines yet."
            : `${list.length - open.length} of ${list.length} done${overdue ? ` · ${overdue} overdue` : ""}${soon ? ` · ${soon} due this week` : ""}${delivery ? ` · delivery ${new Date(`${delivery}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long" })}` : ""}`}
        </p>
      </div>
      {canEdit && list.length === 0 && <UsualScheduleForm issueId={issue.id} defaultDelivery={addDays(today, 60)} />}
      <ol className="relative space-y-3 border-l-2 border-neutral-200 pl-6" aria-label="Deadlines">
        {list.map((d) => (
          <DeadlineRow key={d.id} d={d} team={team.map((t) => ({ id: t.id, name: t.name }))} canEdit={canEdit} issueTitle={`${issue.title} ${issue.year}`} />
        ))}
      </ol>
      {canEdit && (
        <div className="grid gap-4 sm:grid-cols-2">
          <AddDeadlineForm issueId={issue.id} team={team.map((t) => ({ id: t.id, name: t.name }))} kinds={DEADLINE_KINDS} defaultDate={today} />
          {list.length > 0 && <UsualScheduleForm issueId={issue.id} defaultDelivery={delivery ?? addDays(today, 60)} compact />}
        </div>
      )}
      <p className="rounded border border-dashed bg-white px-4 py-3 text-sm text-neutral-600">
        Automatic WhatsApp reminders will start once WhatsApp Business is connected. Until then, use “Remind” to send a ready-made message from your phone. When “Entries close” passes, the public entry form stops taking entries.
      </p>
    </div>
  );
}
