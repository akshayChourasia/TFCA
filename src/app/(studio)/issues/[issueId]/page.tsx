import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { loadIssue, type LoadedPage } from "@/lib/issue-data";
import { readOnlyReason } from "@/lib/issue-state";
import { FILLERS, flatplanStats, isReady, saddleSheets, sectionColor, sectionRuns } from "@/lib/flatplan";
import { PageThumb } from "@/components/PageThumb";
import { PageActions, AddPageBar } from "@/components/FlatplanControls";
import { AddSheetButtons, FillerTray } from "@/components/FlatplanTools";
import { Icon } from "@/components/Shell";
import { TEMPLATES, templateByKey } from "@/templates";
import type { RenderContext } from "@/templates/types";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = {
  empty: "Needs filler",
  draft: "Draft",
  proofreading: "Proofreading",
  approved: "Approved",
  locked: "Locked",
};
const STATUS_STYLE: Record<string, string> = {
  empty: "bg-danger-container text-[#93000a]",
  draft: "bg-tertiary-fixed text-[#6e3900]",
  proofreading: "bg-surface-highest text-secondary",
  approved: "bg-[#cfe9d8] text-[#0d5c2e]",
  locked: "bg-primary-container text-white",
};
const STATUS_DOT: Record<string, string> = {
  empty: "bg-danger",
  draft: "bg-tertiary",
  proofreading: "bg-secondary",
  approved: "bg-[#1f8a4c]",
  locked: "bg-primary-container",
};
const VIEW_ICON = { spreads: "auto_stories", single: "grid_view", imposition: "print" } as const;
const VIEWS = { spreads: "Spreads", single: "Single pages", imposition: "Printer sheets" } as const;
type View = keyof typeof VIEWS;
type Ctx = Omit<RenderContext, "section" | "pageNumber">;

export default async function FlatplanPage(props: PageProps<"/issues/[issueId]">) {
  const { issueId } = await props.params;
  const sp = await props.searchParams;
  const user = await requireUser();
  const loaded = await loadIssue(user.org.id, issueId);
  if (!loaded) notFound();
  const { issue, ctx } = loaded;
  // Group by the section printed in each page's header band (the template's default when none is set).
  const pages = loaded.pages.map((p) => ({
    ...p,
    section: p.section?.trim() || (p.templateKey === "cover" ? "Cover" : templateByKey(p.templateKey).defaultSection) || null,
  }));
  const readOnly = readOnlyReason(issue);
  const manage = can(user.role, "issues.manage") && !readOnly;

  const view: View = sp.view === "single" || sp.view === "imposition" ? sp.view : "spreads";
  const fSection = typeof sp.section === "string" ? sp.section : null;
  const fStatus = typeof sp.status === "string" ? sp.status : null;
  const matches = (p: LoadedPage) =>
    (!fSection || (p.section?.trim() || "No section") === fSection) && (!fStatus || p.status === fStatus);
  const href = (patch: Record<string, string | null>) => {
    const q = new URLSearchParams();
    const next = { view: view === "spreads" ? null : view, section: fSection, status: fStatus, ...patch };
    for (const [k, v] of Object.entries(next)) if (v) q.set(k, v);
    const s = q.toString();
    return `/issues/${issue.id}${s ? `?${s}` : ""}`;
  };

  const stats = flatplanStats(pages);
  const runs = sectionRuns(pages);
  const sectionCounts = new Map<string, number>();
  for (const r of runs) sectionCounts.set(r.name, (sectionCounts.get(r.name) ?? 0) + r.pages.length);
  const statusCounts = new Map<string, number>();
  for (const p of pages) statusCounts.set(p.status, (statusCounts.get(p.status) ?? 0) + 1);
  const byNumber = new Map(pages.map((p) => [p.pageNumber, p]));
  const { sheets } = saddleSheets(pages.length);
  const sheetReady = (sides: { left: number; right: number }[]) =>
    sides.every((s) => [s.left, s.right].every((n) => byNumber.get(n) && isReady(byNumber.get(n)!.status)));
  const lastPos = pages.length >= 2 ? pages[pages.length - 2].position : null;

  // Reader spreads: the cover alone, then pairs (2–3, 4–5, ...), grouped by the section of their first page.
  const spreads: LoadedPage[][] = [];
  if (pages.length) spreads.push([pages[0]]);
  for (let i = 1; i < pages.length; i += 2) spreads.push(pages.slice(i, i + 2));
  const groups: { name: string; spreads: LoadedPage[][] }[] = [];
  for (const s of spreads) {
    const name = s[0].section?.trim() || "No section";
    const g = groups[groups.length - 1];
    if (g && g.name === name) g.spreads.push(s);
    else groups.push({ name, spreads: [s] });
  }

  const card = (p: LoadedPage, w = 150) => (
    <PageCard key={p.id} p={p} ctx={ctx} w={w} dim={!matches(p)} issueId={issue.id} manage={manage} total={pages.length} />
  );

  const approvedPct = stats.total ? Math.round((stats.approved / stats.total) * 100) : 0;
  return (
    <div className="space-y-4 p-6 lg:p-8">
      <section className="relative overflow-hidden rounded-lg bg-gradient-to-r from-primary via-primary-container to-secondary p-6 text-white shadow-[0px_20px_25px_-5px_rgba(0,0,0,0.1),0px_8px_10px_-6px_rgba(0,0,0,0.1)]">
        <div className="pointer-events-none absolute -right-16 -top-16 size-80 rounded-xl bg-secondary-container/10 blur-[64px]" />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              {issue.editionLabel && (
                <span className="rounded-sm bg-tertiary-fixed px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.55px] text-[#2f1500]">{issue.editionLabel}</span>
              )}
              <span className="flex items-center gap-1 rounded-sm bg-white/15 px-2 py-0.5 text-[11px] font-bold tracking-[0.66px] text-surface-highest backdrop-blur-md">
                <Icon name="verified" className="text-[12px] text-secondary-container" />
                {stats.multipleOf4 ? "4n page check passing" : `Add ${stats.toAdd} pages for printing`}
              </span>
            </div>
            <h1 className="mt-2 font-serif text-4xl font-bold leading-[44px] tracking-[-0.9px]">
              {issue.title} {issue.year}
            </h1>
            <p className="mt-1 text-[15px] text-surface-highest/90">A4 · saddle stitch · {stats.sheets} printer sheet{stats.sheets === 1 ? "" : "s"}</p>
          </div>
          <div className="flex max-w-md flex-wrap gap-2">
            {manage && <AddSheetButtons issueId={issue.id} toAdd={stats.toAdd} hero />}
            <Link href={`/issues/${issue.id}/preview`} className="flex items-center gap-1.5 rounded bg-tertiary px-3 py-2 text-sm font-bold text-white shadow-md hover:brightness-105">
              <Icon name="menu_book" className="text-[16px]" />
              Live spread view
            </Link>
            {can(user.role, "ads.manage") && (
              <Link href={`/issues/${issue.id}/ads`} className="flex items-center gap-1.5 rounded bg-white/10 px-3 py-2 text-sm font-semibold backdrop-blur-md hover:bg-white/20">
                <Icon name="receipt_long" className="text-[16px]" />
                Ads & invoices
              </Link>
            )}
          </div>
        </div>
        <div className="relative mt-4 grid grid-cols-2 gap-2 border-t border-surface-highest/15 pt-3 md:grid-cols-3 xl:grid-cols-6">
          <Stat label="Pages" value={`${stats.total}`} note={stats.multipleOf4 ? `${stats.sheets} sheets · multiple of 4` : `Add ${stats.toAdd} for printing`} icon="layers" />
          <Stat label="4n saddle match" value={stats.multipleOf4 ? "Valid" : "Not yet"} note="Wire stitch" accent icon={stats.multipleOf4 ? "check_circle" : "error"} />
          <Stat label="Approved" value={`${stats.approved}`} note={`${stats.approvedPct}% of pages`} badge={`${approvedPct}%`} />
          <Stat label="In progress" value={`${stats.inProgress}`} note="Draft or proofreading" icon="pending_actions" />
          <Stat label="Needs filler" value={`${stats.needsFiller}`} note="Empty pages" warn={stats.needsFiller > 0} icon="warning" />
          <Stat label="Sections" value={`${sectionCounts.size}`} note={[...sectionCounts.keys()].slice(0, 3).join(", ")} icon="category" />
        </div>
      </section>

      {readOnly && <div className="rounded-lg bg-surface-high px-4 py-2 text-sm font-semibold text-ink">{readOnly}</div>}

      <div className="space-y-2 rounded-lg bg-surface-low p-3 shadow-[0px_1px_3px_0px_rgba(0,0,0,0.04)]">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="flex items-center gap-1 text-xs font-bold uppercase tracking-[0.6px] text-ink-muted">
            <Icon name="filter_alt" className="text-[14px] text-secondary" />
            Sections
          </span>
          <Chip href={href({ section: null })} active={!fSection} count={pages.length}>All</Chip>
          {[...sectionCounts].map(([name, n]) => (
            <Chip key={name} href={href({ section: fSection === name ? null : name })} active={fSection === name} color={sectionColor(name)} count={n}>
              {name}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-outline-variant/30 pt-2 text-xs">
          <span className="font-bold uppercase tracking-[0.6px] text-ink-muted">Status</span>
          {Object.keys(STATUS_LABEL)
            .filter((s) => statusCounts.has(s))
            .map((s) => (
              <Link
                key={s}
                href={href({ status: fStatus === s ? null : s })}
                className={`flex items-center gap-1.5 rounded px-2 py-1 font-semibold ${
                  fStatus === s ? "bg-primary-container text-white" : s === "empty" ? "bg-danger-container text-[#93000a]" : "bg-surface-mid text-ink hover:bg-surface-high"
                }`}
              >
                <span className={`inline-block size-3 rounded-sm ${STATUS_DOT[s]}`} />
                {STATUS_LABEL[s]} ({statusCounts.get(s)})
              </Link>
            ))}
          <span className="ml-auto flex gap-0.5 rounded bg-surface-mid p-0.5 text-sm">
            {(Object.keys(VIEWS) as View[]).map((v) => (
              <Link
                key={v}
                href={href({ view: v === "spreads" ? null : v })}
                className={`flex items-center gap-1 rounded px-2.5 py-1 font-semibold ${v === view ? "bg-white text-primary shadow-sm" : "text-ink-muted hover:text-ink"}`}
              >
                <Icon name={VIEW_ICON[v]} className="text-[16px]" />
                {VIEWS[v]}
              </Link>
            ))}
          </span>
        </div>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_300px]">
        <div className="min-w-0">
          {view === "spreads" &&
            groups.map((g, gi) => (
              <section key={gi} className={`mb-4 rounded-lg p-4 ${g.spreads.some((s) => s.some((p) => p.status === "empty")) ? "bg-danger-container/30 ring-1 ring-danger/20" : "bg-surface-low"}`}>
                <h2 className="flex flex-wrap items-center gap-2 text-base font-bold text-primary">
                  <span className="inline-block size-3 rounded-sm" style={{ background: sectionColor(g.name) }} />
                  {g.name}
                  <span className="text-xs font-semibold text-ink-muted">
                    · Pages {g.spreads[0][0].pageNumber} to {g.spreads.at(-1)!.at(-1)!.pageNumber}
                  </span>
                  {g.spreads.some((s) => s.some((p) => p.status === "empty")) && (
                    <span className="ml-auto flex items-center gap-1 rounded-sm bg-danger-container px-2 py-0.5 text-[11px] font-bold text-[#93000a]">
                      <Icon name="error" className="text-[12px]" />
                      Needs filler
                    </span>
                  )}
                </h2>
                <div className="mt-3 flex flex-wrap gap-3">
                  {g.spreads.map((s, si) => (
                    <div key={si} className={`rounded-lg bg-white p-3 shadow-sm ring-1 ${s.some((p) => p.status === "empty") ? "border-2 border-dashed border-danger/60 ring-0" : "ring-outline-variant/30"}`}>
                      <div className="mb-2 flex items-center justify-between gap-3 text-[11px] font-bold uppercase tracking-[0.5px] text-ink-muted">
                        <span>{s.length === 1 ? (s[0].pageNumber === 1 ? "Front cover" : "Back cover") : `Spread · pages ${s[0].pageNumber} & ${s[1].pageNumber}`}</span>
                      </div>
                      <div className="flex gap-0.5">{s.map((p) => card(p))}</div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          {view === "single" && <div className="flex flex-wrap gap-4 rounded-lg bg-surface-low p-4">{pages.map((p) => card(p, 130))}</div>}
          {view === "imposition" && (
            <div className="space-y-4">
              <p className="text-sm text-neutral-600">
                How the printer pairs pages on each folded sheet. In every pair the page numbers add up to {Math.ceil(pages.length / 4) * 4 + 1}.
              </p>
              {sheets.map((sh) => (
                <div key={sh.sheet} className="card p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    Sheet {sh.sheet}
                    <span className={`rounded px-1.5 py-0.5 text-xs ${sheetReady(sh.sides) ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>
                      {sheetReady(sh.sides) ? "All 4 pages approved" : "Needs approval"}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-8">
                    {sh.sides.map((side, i) => (
                      <div key={i}>
                        <div className="mb-1 text-xs text-neutral-500">{i === 0 ? "Outside" : "Inside"}: pages {side.left} + {side.right}</div>
                        <div className="flex gap-0.5">
                          {[side.left, side.right].map((n) => {
                            const p = byNumber.get(n);
                            return p ? (
                              card(p, 120)
                            ) : (
                              <div key={n} className="flex h-[170px] w-[120px] items-center justify-center border border-dashed text-xs text-neutral-400">
                                Page {n} missing
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          {manage && (
            <AddPageBar
              issueId={issue.id}
              templates={TEMPLATES.map((t) => ({ key: t.key, name: t.name }))}
              positions={pages.map((p) => ({ position: p.position, label: `${p.pageNumber}. ${p.title}` }))}
            />
          )}
        </div>

        <aside className="space-y-4">
          <div className="card p-4 text-sm">
            <h2 className="flex items-center gap-2 text-base font-bold text-primary">
              <Icon name="print" className="text-[18px] text-secondary" />
              Printer sheets
            </h2>
            <p className="mt-1 text-neutral-600">
              {stats.sheets} sheet{stats.sheets === 1 ? "" : "s"}, folded in half. Pairs are fixed by saddle stitching.
            </p>
            <ul className="mt-2 space-y-1">
              {sheets.map((sh) => (
                <li key={sh.sheet} className={`flex items-center justify-between rounded px-2 py-1.5 font-mono text-xs ${sheetReady(sh.sides) ? "bg-surface-low" : "bg-danger-container/40"}`}>
                  <span>Sheet {sh.sheet}</span>
                  <span className="font-mono text-xs">
                    {sh.sides.map((s) => `${s.right}+${s.left}`).join(" · ")}
                  </span>
                  <span className={sheetReady(sh.sides) ? "text-emerald-700" : "text-amber-700"}>{sheetReady(sh.sides) ? "✓" : "•"}</span>
                </li>
              ))}
            </ul>
            <Link href={href({ view: "imposition" })} className="mt-3 flex items-center justify-center gap-1.5 rounded bg-surface-high px-3 py-2 font-semibold text-primary hover:bg-surface-highest">
              Show printer sheets
            </Link>
          </div>
          {manage && (
            <FillerTray
              key={pages.filter((p) => p.status === "empty").map((p) => p.id).join()}
              issueId={issue.id}
              fillers={FILLERS.map(({ key, name, description, templateKey }) => ({ key, name, description, templateKey }))}
              emptyPages={pages.filter((p) => p.status === "empty").map((p) => ({ id: p.id, label: `Empty page ${p.pageNumber}` }))}
              beforeBackCover={lastPos}
            />
          )}
        </aside>
      </div>
    </div>
  );
}

function PageCard(props: { p: LoadedPage; ctx: Ctx; w: number; dim: boolean; issueId: string; manage: boolean; total: number }) {
  const { p } = props;
  return (
    <div style={{ width: props.w }} className={props.dim ? "opacity-25" : ""}>
      <Link href={`/issues/${props.issueId}/pages/${p.id}`} className="block ring-offset-2 hover:ring-2 ring-[#006398]">
        <PageThumb page={p} ctx={{ ...props.ctx, pageNumber: p.pageNumber }} widthPx={props.w} />
      </Link>
      <div className="mt-1.5 flex items-center justify-between gap-1 text-xs">
        <span className="font-semibold">{p.pageNumber}</span>
        <span className={`rounded-sm px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.4px] ${STATUS_STYLE[p.status]}`}>{STATUS_LABEL[p.status]}</span>
      </div>
      <div className="flex items-center gap-1 text-xs text-neutral-700" title={p.title}>
        <span className="inline-block h-2 w-2 shrink-0 rounded-sm" style={{ background: sectionColor(p.section?.trim() || "No section") }} />
        <span className="truncate">{p.status === "empty" ? "Empty page" : p.title}</span>
      </div>
      {props.manage && <PageActions pageId={p.id} isFirst={p.pageNumber === 1} isLast={p.pageNumber === props.total} />}
    </div>
  );
}

function Stat(props: { label: string; value: string; note: string; warn?: boolean; accent?: boolean; icon?: string; badge?: string }) {
  return (
    <div className={`flex items-center justify-between gap-2 rounded-lg p-3 backdrop-blur-sm ${props.warn ? "border border-danger/30 bg-danger-container/20" : "bg-white/10"}`}>
      <div className="min-w-0">
        <div className={`text-[11px] font-bold uppercase tracking-[0.66px] ${props.warn ? "text-danger-container" : "text-surface-highest"}`}>{props.label}</div>
        <div className={`text-lg font-bold leading-6 ${props.warn ? "text-danger-container" : props.accent ? "text-secondary-container" : "text-white"}`}>{props.value}</div>
        <div className="truncate text-[11px] tracking-[0.3px] text-surface-highest/80">{props.note}</div>
      </div>
      {props.badge ? (
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary/40 text-xs font-bold">{props.badge}</span>
      ) : props.icon ? (
        <Icon name={props.icon} className={`text-[18px] ${props.warn ? "text-danger-container" : "text-secondary-container"}`} />
      ) : null}
    </div>
  );
}

function Chip({ href, active, color, count, children }: { href: string; active: boolean; color?: string; count: number; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${active ? "bg-primary-container text-white" : "bg-surface-mid text-ink hover:bg-surface-high"}`}
    >
      {color && <span className="inline-block size-2 rounded-full" style={{ background: color }} />}
      {children}
      <span className={`rounded-full px-1.5 text-[11px] font-bold ${active ? "bg-white text-primary" : "text-ink-muted"}`}>{count}</span>
    </Link>
  );
}
