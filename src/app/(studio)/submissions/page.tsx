import Link from "next/link";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { and, asc, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { currentIssueId } from "@/lib/submission-store";
import { templateByKey } from "@/templates";
import {
  CATEGORIES,
  LANGUAGES,
  SOURCES,
  SUBMISSION_STATUSES,
  formatNumber,
  photoQuality,
  printSizeCm,
  wordCount,
} from "@/lib/submissions";
import { CopyLink, PaperEntryForm, SubmissionControls } from "@/components/SubmissionTools";
import { Icon } from "@/components/Shell";

export const dynamic = "force-dynamic";

const QUALITY_STYLE = {
  good: "bg-emerald-100 text-emerald-800",
  ok: "bg-amber-100 text-amber-800",
  low: "bg-rose-100 text-rose-800",
  unknown: "bg-neutral-100 text-neutral-600",
} as const;

const STATUS_STYLE: Record<string, string> = {
  received: "bg-sky-100 text-sky-800",
  shortlisted: "bg-violet-100 text-violet-800",
  editing: "bg-amber-100 text-amber-800",
  proofreading: "bg-orange-100 text-orange-800",
  approved: "bg-emerald-100 text-emerald-800",
  placed: "bg-[#1b365d] text-white",
  rejected: "bg-neutral-200 text-neutral-600",
};

export default async function SubmissionsPage({ searchParams }: PageProps<"/submissions">) {
  const user = await requireUser();
  if (!can(user.role, "pages.edit")) return <div className="p-4 md:p-8 text-neutral-600">Only the editorial team can see submissions.</div>;
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const cat = one("cat");
  const q = one("q").trim();
  const lang = one("lang");
  const status = one("status");
  const selectedId = one("id");
  const org = user.org;
  const c = schema.contentItems;

  const all = await db.query.contentItems.findMany({ where: eq(c.orgId, org.id), orderBy: [desc(c.number)] });
  const assets = all.length
    ? await db.query.submissionAssets.findMany({
        where: inArray(
          schema.submissionAssets.contentId,
          all.map((a) => a.id),
        ),
        orderBy: [asc(schema.submissionAssets.createdAt)],
      })
    : [];
  const assetsOf = (id: string) => assets.filter((a) => a.contentId === id);

  const filters: SQL[] = [eq(c.orgId, org.id)];
  if (cat && cat in CATEGORIES) filters.push(eq(c.category, cat));
  // Bilingual entries show under both Hindi and English.
  if (lang && lang in LANGUAGES) filters.push(lang === "both" ? eq(c.language, lang) : inArray(c.language, [lang, "both"]));
  if (status && status in SUBMISSION_STATUSES) filters.push(eq(c.status, status as keyof typeof SUBMISSION_STATUSES));
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    filters.push(or(ilike(c.title, like), ilike(c.authorName, like), ilike(c.unit, like), ilike(c.originalBody, like))!);
  }
  const shown = await db.query.contentItems.findMany({ where: and(...filters), orderBy: [desc(c.number)] });

  const weekAgo = daysAgo(7);
  const lowPhotos = assets.filter((a) => photoQuality(a.widthPx).level === "low").length;
  const stats = [
    { label: "Total entries", value: all.length },
    { label: "This week", value: all.filter((a) => a.createdAt.getTime() >= weekAgo).length },
    {
      label: "Hindi / English",
      value: `${all.filter((a) => a.language !== "en").length} / ${all.filter((a) => a.language !== "hi").length}`,
    },
    { label: "Shortlisted", value: all.filter((a) => a.status === "shortlisted").length },
    { label: "Awaiting proofreading", value: all.filter((a) => a.status === "proofreading").length },
    { label: "Low-resolution photos", value: lowPhotos, warn: lowPhotos > 0 },
  ];

  const selected = selectedId ? all.find((a) => a.id === selectedId) : undefined;
  const issueId = await currentIssueId(org.id);
  const pageRows = issueId
    ? await db.query.pages.findMany({ where: eq(schema.pages.issueId, issueId), orderBy: [asc(schema.pages.position)] })
    : [];
  const pages = pageRows
    .filter((p) => ["story", "article", "collage"].includes(p.templateKey))
    .map((p) => ({ id: p.id, label: `Page ${p.position} · ${templateByKey(p.templateKey).name}${p.section ? ` · ${p.section}` : ""}` }));
  const team = selected
    ? (await db.query.teamUsers.findMany({ where: eq(schema.teamUsers.orgId, org.id), orderBy: [asc(schema.teamUsers.name)] })).map((t) => ({
        id: t.id,
        name: t.name,
      }))
    : [];

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const publicUrl = `${proto}://${host}/submit/${org.slug}`;
  const qr = await QRCode.toDataURL(publicUrl, { margin: 1, width: 240, color: { dark: "#1b365d" } });

  const href = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams();
    const merged = { cat, q, lang, status, id: selectedId, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) next.set(k, v);
    const s = next.toString();
    return s ? `/submissions?${s}` : "/submissions";
  };
  const counts = (k: string) => all.filter((a) => a.category === k).length;

  return (
    <div className="p-4 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl bg-gradient-to-br from-surface-low to-surface-mid p-5 md:p-6 shadow-[0px_1px_8px_0px_rgba(0,0,0,0.04)]">
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.66px] text-secondary"><Icon name="move_to_inbox" className="text-[14px]" />Submissions & intake</div>
<h1 className="font-serif text-2xl md:text-3xl font-bold tracking-[-0.5px] text-primary">Submissions</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Stories, poems, drawings and photos from residents. The original is always kept; edits happen on the Editorial desk.
          </p>
        </div>
        <div className="flex gap-2 text-sm">
          <a href="/api/submissions/csv" className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5">
            Export CSV
          </a>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {stats.map((s) => (
          <div key={s.label} className={`card p-3 ${s.warn ? "border-rose-300" : ""}`}>
            <div className="text-xs text-neutral-500">{s.label}</div>
            <div className={`mt-1 text-xl font-semibold ${s.warn ? "text-rose-700" : ""}`}>{s.value}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <nav className="flex flex-wrap gap-1 border-b text-sm" aria-label="Categories">
            <Link href={href({ cat: null, id: null })} className={`px-3 py-2 ${!cat ? "border-b-2 border-[#1b365d] font-semibold" : "text-neutral-600"}`}>
              All ({all.length})
            </Link>
            {Object.entries(CATEGORIES).map(([k, v]) => (
              <Link key={k} href={href({ cat: k, id: null })} className={`px-3 py-2 ${cat === k ? "border-b-2 border-[#1b365d] font-semibold" : "text-neutral-600"}`}>
                {v} ({counts(k)})
              </Link>
            ))}
          </nav>
          <form className="mt-3 flex flex-wrap gap-2 text-sm" action="/submissions">
            {cat && <input type="hidden" name="cat" value={cat} />}
            <input name="q" defaultValue={q} placeholder="Search name, flat, title or text" className="min-w-56 flex-1 rounded border px-3 py-1.5" />
            <select name="lang" defaultValue={lang} className="rounded border px-2 py-1.5" aria-label="Language">
              <option value="">Any language</option>
              {Object.entries(LANGUAGES).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <select name="status" defaultValue={status} className="rounded border px-2 py-1.5" aria-label="Status">
              <option value="">Any status</option>
              {Object.entries(SUBMISSION_STATUSES).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <button className="rounded bg-[#1b365d] px-3 py-1.5 font-semibold text-white">Filter</button>
            {(q || lang || status) && (
              <Link href={href({ q: null, lang: null, status: null, id: null })} className="px-2 py-1.5 text-neutral-600 underline">
                Clear
              </Link>
            )}
          </form>

          <div className="mt-3 overflow-x-auto card">
            <table className="w-full text-sm">
              <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Resident</th>
                  <th className="px-3 py-2">Entry</th>
                  <th className="px-3 py-2">Photos</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-neutral-500">
                      {all.length === 0 ? "No entries yet. Share the submission link below with residents." : "Nothing matches these filters."}
                    </td>
                  </tr>
                )}
                {shown.map((s) => {
                  const photos = assetsOf(s.id);
                  const worst = photos.map((p) => photoQuality(p.widthPx)).sort((a, b) => rank(a.level) - rank(b.level))[0];
                  return (
                    <tr key={s.id} className={`border-t align-top ${s.id === selectedId ? "bg-sky-50" : "hover:bg-neutral-50"}`}>
                      <td className="px-3 py-2 font-mono text-xs">
                        <Link href={href({ id: s.id })} className="text-[#006398] underline">{formatNumber(s.number)}</Link>
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium">{s.authorName}</div>
                        <div className="text-xs text-neutral-500">
                          {[s.unit, SOURCES[s.source]].filter(Boolean).join(" · ")}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <Link href={href({ id: s.id })} className="font-medium hover:underline">{s.title}</Link>
                        <div className="text-xs text-neutral-500">
                          {CATEGORIES[s.category as keyof typeof CATEGORIES] ?? s.category} · {LANGUAGES[s.language as keyof typeof LANGUAGES] ?? s.language}
                          {s.originalBody && ` · ${wordCount(s.originalBody)} words`}
                        </div>
                        {s.originalBody && <div className="mt-0.5 line-clamp-1 text-xs text-neutral-600">{s.originalBody.slice(0, 140)}</div>}
                      </td>
                      <td className="px-3 py-2">
                        {photos.length > 0 ? (
                          <div className="flex items-center gap-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={photos[0].url} alt="" className="h-10 w-10 rounded object-cover" />
                            <span className={`rounded px-1.5 py-0.5 text-xs ${QUALITY_STYLE[worst.level]}`}>
                              {photos.length > 1 ? `${photos.length} · ` : ""}
                              {worst.label}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-neutral-400">None</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <span className={`whitespace-nowrap rounded px-2 py-0.5 text-xs ${STATUS_STYLE[s.status] ?? ""}`}>
                          {SUBMISSION_STATUSES[s.status as keyof typeof SUBMISSION_STATUSES] ?? s.status}
                        </span>
                        {!s.consent && <div className="mt-1 text-xs text-rose-700">No consent</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4">
            <PaperEntryForm />
          </div>
        </div>

        <aside className="space-y-4">
          {selected ? (
            <section className="card p-4" aria-label="Submission detail">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-xs text-neutral-500">{formatNumber(selected.number)} · {SOURCES[selected.source]}</div>
                  <h2 className="font-bold text-primary">{selected.title}</h2>
                  <div className="text-sm text-neutral-600">
                    {selected.authorName}
                    {selected.unit && `, ${selected.unit}`}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 text-sm">
                  <Link href={href({ id: null })} className="text-neutral-500 underline">Close</Link>
                  <Link href={`/editorial?view=desk&id=${selected.id}`} className="text-[#006398] underline">Open in Editorial desk</Link>
                </div>
              </div>
              <div className="mt-3 space-y-1 text-xs">
                <div className={selected.consent ? "text-emerald-700" : "text-rose-700"}>
                  {selected.consent ? "✓ Permission to print and share online" : "✗ No permission recorded. Do not print."}
                </div>
                {selected.isMinor && <div className="text-amber-800">Under 18 · parent: {selected.parentName ?? "not given"}</div>}
                {selected.note && <div className="text-neutral-600">Note: {selected.note}</div>}
                {selected.phone && <div className="text-neutral-600">Mobile: {selected.phone}</div>}
                {selected.email && <div className="text-neutral-600">Email: {selected.email}</div>}
              </div>
              {selected.originalBody && (
                <div className="mt-3">
                  <div className="text-xs font-semibold text-neutral-500">As received · {wordCount(selected.originalBody)} words</div>
                  <div className="mt-1 max-h-64 overflow-y-auto whitespace-pre-wrap rounded bg-neutral-50 p-2 text-sm">{selected.originalBody}</div>
                </div>
              )}
              {assetsOf(selected.id).length > 0 && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {assetsOf(selected.id).map((a) => {
                    const qy = photoQuality(a.widthPx);
                    const size = a.widthPx && a.heightPx ? printSizeCm(a.widthPx, a.heightPx) : null;
                    return (
                      <a key={a.id} href={a.url} target="_blank" rel="noreferrer" className="block">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={a.url} alt={a.fileName} className="aspect-square w-full rounded object-cover" />
                        <div className={`mt-1 rounded px-1.5 py-0.5 text-xs ${QUALITY_STYLE[qy.level]}`}>{qy.label}</div>
                        {size && (
                          <div className="text-[11px] text-neutral-500">
                            {a.widthPx}×{a.heightPx}px · up to {size.w}×{size.h} cm
                          </div>
                        )}
                      </a>
                    );
                  })}
                </div>
              )}
              <div className="mt-4 border-t pt-3">
                <SubmissionControls
                  key={selected.id + selected.status}
                  id={selected.id}
                  status={selected.status}
                  assigneeId={selected.assigneeId}
                  team={team}
                  pages={pages}
                  placedPageId={selected.pageId}
                  phone={selected.phone}
                  name={selected.authorName ?? ""}
                  number={formatNumber(selected.number)}
                />
                {!issueId && <p className="mt-2 text-xs text-neutral-500">Create an issue to place entries on its pages.</p>}
              </div>
            </section>
          ) : (
            <section className="rounded-lg border border-dashed bg-white p-4 text-sm text-neutral-500">Pick an entry to read it, check its photos and place it on a page.</section>
          )}

          <section className="card p-4 text-sm">
            <h2 className="font-bold text-primary">Collect entries from residents</h2>
            <p className="mt-1 text-neutral-600">Share this link on the township WhatsApp group, or print the QR code on the notice board.</p>
            <div className="mt-2 break-all rounded bg-neutral-50 px-2 py-1 font-mono text-xs">{publicUrl}</div>
            <div className="mt-2 flex gap-3">
              <CopyLink url={publicUrl} />
              <a href={publicUrl} target="_blank" rel="noreferrer" className="text-[#006398] underline">Open form</a>
              <a href={qr} download={`${org.slug}-submit-qr.png`} className="text-[#006398] underline">Download QR</a>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="QR code for the submission form" className="mt-3 h-40 w-40" />
          </section>

          <section className="card p-4 text-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-primary">WhatsApp reminder blast</h2>
              <span className="rounded bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600">Coming soon</span>
            </div>
            <p className="mt-1 text-neutral-600">
              Sending the link to every resident at once needs the WhatsApp Business API. Until then, use &ldquo;Message on WhatsApp&rdquo; on an entry, or share the link in your group.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

function rank(level: "good" | "ok" | "low" | "unknown") {
  return { low: 0, unknown: 1, ok: 2, good: 3 }[level];
}

/** Timestamp for n days before this request. */
function daysAgo(n: number) {
  return new Date().getTime() - n * 86400_000;
}
