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
  empty: "bg-rose-100 text-rose-800",
  draft: "bg-amber-100 text-amber-800",
  proofreading: "bg-sky-100 text-sky-800",
  approved: "bg-emerald-100 text-emerald-800",
  locked: "bg-neutral-800 text-white",
};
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

  return (
    <div className="p-6 lg:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">
            {issue.title} {issue.year}
          </h1>
          <p className="text-sm text-neutral-600 mt-1">{[issue.editionLabel, "A4 · saddle stitch"].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {manage && <AddSheetButtons issueId={issue.id} toAdd={stats.toAdd} />}
          {can(user.role, "ads.manage") && (
            <Link href={`/issues/${issue.id}/ads`} className="rounded border bg-white px-3 py-1.5 text-sm font-medium hover:bg-neutral-50">
              Ads & invoices
            </Link>
          )}
        </div>
      </div>

      {readOnly && <div className="mt-4 rounded border border-neutral-300 bg-neutral-100 px-4 py-2 text-sm text-neutral-800">{readOnly}</div>}

      <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Pages" value={`${stats.total}`} note={stats.multipleOf4 ? `${stats.sheets} sheets · multiple of 4` : `Add ${stats.toAdd} for printing`} warn={!stats.multipleOf4} />
        <Stat label="Approved" value={`${stats.approved}`} note={`${stats.approvedPct}% of pages`} />
        <Stat label="In progress" value={`${stats.inProgress}`} note="Draft or proofreading" />
        <Stat label="Needs filler" value={`${stats.needsFiller}`} note="Empty pages" warn={stats.needsFiller > 0} />
        <Stat label="Sections" value={`${sectionCounts.size}`} note={[...sectionCounts.keys()].slice(0, 3).join(", ")} />
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Sections</span>
        <Chip href={href({ section: null })} active={!fSection}>All ({pages.length})</Chip>
        {[...sectionCounts].map(([name, n]) => (
          <Chip key={name} href={href({ section: fSection === name ? null : name })} active={fSection === name} color={sectionColor(name)}>
            {name} ({n})
          </Chip>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Status</span>
        {Object.keys(STATUS_LABEL)
          .filter((s) => statusCounts.has(s))
          .map((s) => (
            <Chip key={s} href={href({ status: fStatus === s ? null : s })} active={fStatus === s}>
              {STATUS_LABEL[s]} ({statusCounts.get(s)})
            </Chip>
          ))}
        <span className="ml-auto flex gap-1">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <Link
              key={v}
              href={href({ view: v === "spreads" ? null : v })}
              className={`rounded px-3 py-1.5 ${v === view ? "bg-[#1d2b4f] text-white" : "border bg-white hover:bg-neutral-50"}`}
            >
              {VIEWS[v]}
            </Link>
          ))}
        </span>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_300px]">
        <div className="min-w-0">
          {view === "spreads" &&
            groups.map((g, gi) => (
              <section key={gi} className="mb-6 rounded-lg border bg-white p-4">
                <h2 className="flex items-center gap-2 font-semibold">
                  <span className="inline-block h-3 w-3 rounded-sm" style={{ background: sectionColor(g.name) }} />
                  {g.name}
                  <span className="text-xs font-normal text-neutral-500">
                    Pages {g.spreads[0][0].pageNumber}–{g.spreads.at(-1)!.at(-1)!.pageNumber}
                  </span>
                </h2>
                <div className="mt-3 flex flex-wrap gap-x-8 gap-y-6">
                  {g.spreads.map((s, si) => (
                    <div key={si} className={`flex gap-0.5 ${s[0].pageNumber === 1 ? "pl-[150px]" : ""}`}>
                      {s.map((p) => card(p))}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          {view === "single" && <div className="flex flex-wrap gap-4 rounded-lg border bg-white p-4">{pages.map((p) => card(p, 130))}</div>}
          {view === "imposition" && (
            <div className="space-y-4">
              <p className="text-sm text-neutral-600">
                How the printer pairs pages on each folded sheet. In every pair the page numbers add up to {Math.ceil(pages.length / 4) * 4 + 1}.
              </p>
              {sheets.map((sh) => (
                <div key={sh.sheet} className="rounded-lg border bg-white p-4">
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
          <div className="rounded-lg border bg-white p-4 text-sm">
            <h2 className="font-semibold">Printer sheets</h2>
            <p className="mt-1 text-neutral-600">
              {stats.sheets} sheet{stats.sheets === 1 ? "" : "s"}, folded in half. Pairs are fixed by saddle stitching.
            </p>
            <ul className="mt-2 space-y-1">
              {sheets.map((sh) => (
                <li key={sh.sheet} className="flex items-center justify-between rounded px-2 py-1 hover:bg-neutral-50">
                  <span>Sheet {sh.sheet}</span>
                  <span className="font-mono text-xs">
                    {sh.sides.map((s) => `${s.right}+${s.left}`).join(" · ")}
                  </span>
                  <span className={sheetReady(sh.sides) ? "text-emerald-700" : "text-amber-700"}>{sheetReady(sh.sides) ? "✓" : "•"}</span>
                </li>
              ))}
            </ul>
            <Link href={href({ view: "imposition" })} className="mt-2 inline-block text-[#1f5fa8] hover:underline">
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
      <Link href={`/issues/${props.issueId}/pages/${p.id}`} className="block ring-offset-2 hover:ring-2 ring-[#1f5fa8]">
        <PageThumb page={p} ctx={{ ...props.ctx, pageNumber: p.pageNumber }} widthPx={props.w} />
      </Link>
      <div className="mt-1.5 flex items-center justify-between gap-1 text-xs">
        <span className="font-semibold">{p.pageNumber}</span>
        <span className={`rounded px-1.5 py-0.5 ${STATUS_STYLE[p.status]}`}>{STATUS_LABEL[p.status]}</span>
      </div>
      <div className="flex items-center gap-1 text-xs text-neutral-700" title={p.title}>
        <span className="inline-block h-2 w-2 shrink-0 rounded-sm" style={{ background: sectionColor(p.section?.trim() || "No section") }} />
        <span className="truncate">{p.status === "empty" ? "Empty page" : p.title}</span>
      </div>
      {props.manage && <PageActions pageId={p.id} isFirst={p.pageNumber === 1} isLast={p.pageNumber === props.total} />}
    </div>
  );
}

function Stat({ label, value, note, warn }: { label: string; value: string; note: string; warn?: boolean }) {
  return (
    <div className={`rounded-lg border p-3 ${warn ? "border-amber-300 bg-amber-50" : "bg-white"}`}>
      <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
      <div className="truncate text-xs text-neutral-600">{note}</div>
    </div>
  );
}

function Chip({ href, active, color, children }: { href: string; active: boolean; color?: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={`flex items-center gap-1.5 rounded-full border px-3 py-1 ${active ? "border-[#1d2b4f] bg-[#1d2b4f] text-white" : "bg-white hover:bg-neutral-50"}`}>
      {color && <span className="inline-block h-2 w-2 rounded-full" style={{ background: color }} />}
      {children}
    </Link>
  );
}
