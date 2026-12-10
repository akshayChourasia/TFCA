import Link from "next/link";
import { redirect } from "next/navigation";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { ROLE_LABELS, can } from "@/lib/roles";
import { currentIssueId } from "@/lib/submission-store";
import { readOnlyReason } from "@/lib/issue-state";
import { checkText, type StyleRule } from "@/lib/editorial";
import { CATEGORIES, LANGUAGES, SOURCES, SUBMISSION_STATUSES, formatNumber, photoQuality, wordCount } from "@/lib/submissions";
import { templateByKey } from "@/templates";
import { CopyRaw, DocxImport, EditPane, Flagged, NotesPanel, SignoffPanel, TeamPanel } from "@/components/EditorialDesk";
import { StyleGuideEditor } from "@/components/StyleGuideEditor";
import { Icon } from "@/components/Shell";

export const dynamic = "force-dynamic";

/** Statuses an entry moves through on the desk, in order. */
const DESK = ["shortlisted", "editing", "proofreading", "approved"] as const;
const KANBAN = ["received", "shortlisted", "editing", "proofreading", "approved", "placed"] as const;

const timeFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export default async function EditorialPage({ searchParams }: PageProps<"/editorial">) {
  const user = await requireUser();
  if (!can(user.role, "pages.edit")) return <div className="p-4 md:p-8 text-neutral-600">Only the editorial team can use the Editorial desk.</div>;
  const sp = await searchParams;
  const view = sp.view === "kanban" || sp.view === "style" ? sp.view : "desk";
  const selectedId = typeof sp.id === "string" ? sp.id : "";
  const org = user.org;
  const rules = org.houseStyle;

  const all = await db.query.contentItems.findMany({ where: eq(schema.contentItems.orgId, org.id), orderBy: [desc(schema.contentItems.number)] });
  const team = await db.query.teamUsers.findMany({ where: eq(schema.teamUsers.orgId, org.id), orderBy: [asc(schema.teamUsers.name)] });
  const who = (id: string | null) => team.find((t) => t.id === id)?.name ?? null;
  const queue = all.filter((a) => (DESK as readonly string[]).includes(a.status));
  // Keep the open entry in the URL, so it stays open when its status moves on.
  if (view === "desk" && !selectedId && queue.length) redirect(`/editorial?view=desk&id=${queue[queue.length - 1].id}`);
  const stats = [
    { label: "Submitted", value: all.filter((a) => a.status !== "rejected").length },
    { label: "Shortlisted", value: all.filter((a) => a.status === "shortlisted").length },
    { label: "In editing or proofreading", value: all.filter((a) => a.status === "editing" || a.status === "proofreading").length },
    { label: "On the flatplan", value: all.filter((a) => a.status === "placed").length },
  ];
  const tabs = [
    { key: "kanban", label: "Board" },
    { key: "desk", label: "Proofreading desk" },
    { key: "style", label: "Style guide" },
  ];

  return (
    <div className="p-4 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl bg-gradient-to-br from-surface-low to-surface-mid p-5 md:p-6 shadow-[0px_1px_8px_0px_rgba(0,0,0,0.04)]">
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.66px] text-secondary"><Icon name="edit_note" className="text-[14px]" />Editorial & proofreading</div>
<h1 className="font-serif text-2xl md:text-3xl font-bold tracking-[-0.5px] text-primary">Editorial desk</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Edit and proofread entries side by side with the original. The resident&apos;s original is never changed.
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2 text-sm">
          <DocxImport />
          <a href="/api/editorial/report" className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5">
            Export editorial report
          </a>
          <Link href="/submissions" className="rounded bg-[#1b365d] px-3 py-1.5 font-semibold text-white">
            + Add paper / WhatsApp entry
          </Link>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-stretch gap-3">
        {stats.map((s) => (
          <div key={s.label} className="min-w-36 flex-1 card p-3">
            <div className="text-xl font-bold text-primary">{s.value}</div>
            <div className="text-xs text-neutral-500">{s.label}</div>
          </div>
        ))}
        <nav className="flex card p-1 text-sm" aria-label="Views">
          {tabs.map((t) => (
            <Link
              key={t.key}
              href={`/editorial?view=${t.key}${selectedId && t.key === "desk" ? `&id=${selectedId}` : ""}`}
              className={`flex items-center rounded px-3 ${view === t.key ? "bg-[#1b365d] font-semibold text-white" : "text-neutral-600"}`}
              aria-current={view === t.key ? "page" : undefined}
            >
              {t.label}
            </Link>
          ))}
        </nav>
      </div>

      <div className="mt-6">
        {view === "kanban" && <Board items={all} who={who} />}
        {view === "style" && <StyleGuideEditor rules={rules} canEdit={can(user.role, "pages.approve")} />}
        {view === "desk" && (
          <Desk
            userId={user.id}
            canApprove={can(user.role, "pages.approve")}
            orgId={org.id}
            rules={rules}
            queue={queue}
            selected={selectedId ? all.find((a) => a.id === selectedId) : undefined}
            team={team.map((t) => ({ id: t.id, name: t.name, role: ROLE_LABELS[t.role] }))}
            who={who}
          />
        )}
      </div>
    </div>
  );
}

type Item = typeof schema.contentItems.$inferSelect;

function Board({ items, who }: { items: Item[]; who: (id: string | null) => string | null }) {
  return (
    <div className="grid gap-3 overflow-x-auto md:grid-cols-3 xl:grid-cols-6">
      {KANBAN.map((s) => {
        const col = items.filter((i) => i.status === s);
        return (
          <section key={s} className="min-w-48 rounded-lg bg-neutral-100 p-2" aria-label={SUBMISSION_STATUSES[s]}>
            <h2 className="px-1 pb-2 text-sm font-semibold">
              {SUBMISSION_STATUSES[s]} <span className="text-neutral-500">({col.length})</span>
            </h2>
            <ul className="space-y-2">
              {col.map((i) => (
                <li key={i.id}>
                  <Link href={`/editorial?view=desk&id=${i.id}`} className="block rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest p-2 text-sm hover:border-[#1b365d]">
                    <div className="font-mono text-[11px] text-neutral-500">{formatNumber(i.number)} · {CATEGORIES[i.category as keyof typeof CATEGORIES] ?? i.category}</div>
                    <div className="font-medium">{i.title}</div>
                    <div className="text-xs text-neutral-500">{i.authorName}</div>
                    <div className="mt-1 flex flex-wrap gap-1 text-[11px]">
                      {who(i.assigneeId) && <span className="rounded bg-sky-100 px-1.5 text-sky-800">{who(i.assigneeId)}</span>}
                      {!i.consent && <span className="rounded bg-rose-100 px-1.5 text-rose-800">No consent</span>}
                      <span className="text-neutral-500">{wordCount(i.body)} words</span>
                    </div>
                  </Link>
                </li>
              ))}
              {col.length === 0 && <li className="px-1 text-xs text-neutral-500">Nothing here</li>}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

async function Desk(props: {
  userId: string;
  orgId: string;
  canApprove: boolean;
  rules: StyleRule[];
  queue: Item[];
  selected: Item | undefined;
  team: { id: string; name: string; role: string }[];
  who: (id: string | null) => string | null;
}) {
  const { selected, queue, rules } = props;
  if (!selected) {
    return (
      <div className="rounded-lg border border-dashed bg-white p-4 md:p-8 text-center text-sm text-neutral-600">
        Nothing is waiting on the desk. Shortlist entries in <Link href="/submissions" className="text-[#006398] underline">Submissions</Link>, or import Word files.
      </div>
    );
  }
  const [assets, notes, issueId] = await Promise.all([
    db.query.submissionAssets.findMany({ where: eq(schema.submissionAssets.contentId, selected.id), orderBy: [asc(schema.submissionAssets.createdAt)] }),
    db.query.contentNotes.findMany({ where: eq(schema.contentNotes.contentId, selected.id), orderBy: [asc(schema.contentNotes.createdAt)] }),
    currentIssueId(props.orgId),
  ]);
  const issueIds = [issueId, selected.issueId].filter((x): x is string => !!x);
  const pageRows = issueIds.length
    ? await db.query.pages.findMany({ where: inArray(schema.pages.issueId, issueIds), orderBy: [asc(schema.pages.position)] })
    : [];
  const issue = selected.issueId ? await db.query.issues.findFirst({ where: eq(schema.issues.id, selected.issueId) }) : undefined;
  const readOnly = issue ? !!readOnlyReason(issue) : false;
  const pages = pageRows
    .filter((p) => p.issueId === (issueId ?? selected.issueId) && ["story", "article", "collage"].includes(p.templateKey))
    .map((p) => ({ id: p.id, templateKey: p.templateKey, label: `Page ${p.position} · ${templateByKey(p.templateKey).name}${p.section ? ` · ${p.section}` : ""}` }));
  const origFlags = checkText(selected.originalBody, rules).length;

  return (
    <div className="space-y-4">
      {queue.length > 0 && (
        <nav className="flex gap-2 overflow-x-auto pb-1 text-sm" aria-label="On the desk">
          {queue.map((q) => (
            <Link
              key={q.id}
              href={`/editorial?view=desk&id=${q.id}`}
              className={`shrink-0 rounded-full border px-3 py-1 ${q.id === selected.id ? "border-[#1b365d] bg-[#1b365d] text-white" : "bg-white hover:border-neutral-400"}`}
            >
              {formatNumber(q.number)} {q.title.length > 28 ? `${q.title.slice(0, 28)}…` : q.title}
              <span className={`ml-1 text-xs ${q.id === selected.id ? "text-white/70" : "text-neutral-500"}`}>· {SUBMISSION_STATUSES[q.status]}</span>
            </Link>
          ))}
        </nav>
      )}
      {readOnly && <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">This entry belongs to an issue that is archived or locked. It is read only.</div>}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_300px]">
        <section className="card" aria-label="Original">
          <div className="border-b px-4 py-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-primary">Original, as received</h2>
              <span className="rounded bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600">Read only</span>
            </div>
            <div className="mt-2 text-sm">
              <div className="font-medium">{selected.authorName}{selected.unit ? `, ${selected.unit}` : ""}</div>
              <div className="text-xs text-neutral-500">
                {formatNumber(selected.number)} · {CATEGORIES[selected.category as keyof typeof CATEGORIES] ?? selected.category} ·{" "}
                {LANGUAGES[selected.language as keyof typeof LANGUAGES] ?? selected.language} · {SOURCES[selected.source]} · {wordCount(selected.originalBody)} words ·
                received {timeFmt.format(selected.createdAt)}
              </div>
              {selected.email && <div className="text-xs text-neutral-500">{selected.email}</div>}
            </div>
            <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
              <span className="rounded-sm bg-amber-200 px-1">Missing danda</span>
              <span className="rounded-sm bg-neutral-300 px-1">Spacing</span>
              <span className="rounded-sm bg-rose-200 px-1">Township spelling</span>
            </div>
          </div>
          <div className="p-4">
            <h3 className="font-serif text-2xl font-bold">{selected.originalBody ? <Flagged text={titleOf(selected)} rules={rules} /> : titleOf(selected)}</h3>
            <div className="mt-3 whitespace-pre-wrap font-serif leading-8" lang={selected.language === "en" ? "en" : "hi"}>
              {selected.originalBody ? <Flagged text={selected.originalBody} rules={rules} /> : <span className="text-neutral-500">No text. This entry is photos or a drawing.</span>}
            </div>
          </div>
          <div className="flex items-center justify-between border-t px-4 py-2 text-xs text-neutral-500">
            <span>{origFlags ? `${origFlags} style flag${origFlags > 1 ? "s" : ""} in the original` : "No style flags in the original"}</span>
            <CopyRaw text={selected.originalBody} />
          </div>
        </section>

        <EditPane
          key={selected.id}
          readOnly={readOnly}
          rules={rules}
          pages={pages}
          canApprove={props.canApprove}
          item={{
            id: selected.id,
            number: formatNumber(selected.number),
            title: selected.title,
            body: selected.body,
            originalBody: selected.originalBody,
            status: selected.status,
            statusLabel: SUBMISSION_STATUSES[selected.status],
            consent: selected.consent,
            signoff: selected.signoff,
            assigneeId: selected.assigneeId,
            reviewerId: selected.reviewerId,
            targetPageId: selected.targetPageId,
            pageId: selected.pageId,
            approvedBy: props.who(selected.approvedById),
          }}
        />

        <div className="space-y-4">
          <TeamPanel key={`team-${selected.id}`} id={selected.id} assigneeId={selected.assigneeId} reviewerId={selected.reviewerId} team={props.team} readOnly={readOnly} />
          {selected.isMinor && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              By a child under 18. Parent: {selected.parentName ?? "not given"}.
            </div>
          )}
          {assets.length > 0 && (
            <section className="card p-4 text-sm">
              <h2 className="font-bold text-primary">Attached photos</h2>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {assets.map((a) => {
                  const q = photoQuality(a.widthPx);
                  return (
                    <a key={a.id} href={a.url} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={a.url} alt={a.fileName} className="aspect-square w-full rounded object-cover" />
                      <div className={`mt-1 text-xs ${q.level === "low" ? "text-rose-700" : "text-neutral-600"}`}>{q.label}</div>
                    </a>
                  );
                })}
              </div>
            </section>
          )}
          <SignoffPanel id={selected.id} signoff={selected.signoff} assets={assets} readOnly={readOnly} />
          <NotesPanel
            id={selected.id}
            canModerate={props.canApprove}
            notes={notes.map((n) => ({ id: n.id, author: props.who(n.authorId) ?? "Former member", body: n.body, at: timeFmt.format(n.createdAt), mine: n.authorId === props.userId }))}
          />
        </div>
      </div>
    </div>
  );
}

/** The title as the resident sent it. */
function titleOf(item: Item) {
  return item.originalTitle ?? item.title;
}
