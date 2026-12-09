import Link from "next/link";
import { headers } from "next/headers";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { readOnlyReason } from "@/lib/issue-state";
import { loadIssue } from "@/lib/issue-data";
import { DIRECTORY_PER_PAGE, directoryPagesNeeded } from "@/lib/members";
import { PageThumb } from "@/components/PageThumb";
import { AddMemberButton, AllLinksButton, GenerateDirectoryButton, ImportMembers, MemberRow, type MemberRowData } from "@/components/MembersTools";
import { Icon } from "@/components/Shell";

export const dynamic = "force-dynamic";

const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const SOURCE = { team: "by team", self: "by resident", import: "from import" } as const;
const isLive = (m: { updateToken: string | null; updateTokenExpiresAt: Date | null }, now: Date) =>
  !!m.updateToken && !!m.updateTokenExpiresAt && m.updateTokenExpiresAt > now;

export default async function MembersPage({ searchParams }: PageProps<"/members">) {
  const user = await requireUser();
  if (!can(user.role, "members.manage")) return <div className="p-4 md:p-8 text-neutral-600">Only admins, chief editors and editors can see the members list.</div>;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const sector = typeof sp.sector === "string" ? sp.sector : "";
  const show = sp.show === "out" || sp.show === "nophone" ? sp.show : "all";
  const now = new Date();

  const all = await db.query.members.findMany({ where: eq(schema.members.orgId, user.org.id), orderBy: [asc(schema.members.unit), asc(schema.members.name)] });
  const optedIn = all.filter((m) => m.showInDirectory);
  const sectors = [...new Set(all.map((m) => m.sector).filter((s): s is string => !!s))].sort();
  const shown = all.filter(
    (m) =>
      (!sector || m.sector === sector) &&
      (show !== "out" || !m.showInDirectory) &&
      (show !== "nophone" || !m.phone) &&
      (!q || [m.name, m.nameHi, m.unit, m.phone, m.household].some((x) => x?.toLowerCase().includes(q))),
  );
  const pagesNeeded = directoryPagesNeeded(optedIn.length);
  const onLast = optedIn.length - (pagesNeeded - 1) * DIRECTORY_PER_PAGE;
  const missingLinks = all.filter((m) => m.phone && !isLive(m, now)).length;
  const selfUpdated = all.filter((m) => m.selfUpdatedAt).length;

  // Directory pages in the current issue.
  const issue = await db.query.issues.findFirst({
    where: and(eq(schema.issues.orgId, user.org.id), isNull(schema.issues.deletedAt), isNull(schema.issues.archivedAt)),
    orderBy: [desc(schema.issues.year), desc(schema.issues.createdAt)],
  });
  const loaded = issue ? await loadIssue(user.org.id, issue.id) : null;
  const dirPages = loaded?.pages.filter((p) => p.templateKey === "directory") ?? [];
  const firstDir = dirPages[0];
  const lockedReason = issue ? readOnlyReason(issue) : null;

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const origin = `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https")}://${host}`;

  const rows: MemberRowData[] = shown.map((m) => ({
    id: m.id,
    name: m.name,
    nameHi: m.nameHi,
    unit: m.unit,
    sector: m.sector,
    phone: m.phone,
    household: m.household,
    email: m.email,
    emergencyName: m.emergencyName,
    emergencyPhone: m.emergencyPhone,
    profession: m.profession,
    notes: m.notes,
    showInDirectory: m.showInDirectory,
    consentLabel: m.consentAt ? `${m.consentSource ? SOURCE[m.consentSource] : ""} ${day.format(m.consentAt)}`.trim() : null,
    selfUpdated: m.selfUpdatedAt ? day.format(m.selfUpdatedAt) : null,
    linkToken: isLive(m, now) ? m.updateToken : null,
  }));

  const filterHref = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ ...(q ? { q } : {}), ...(sector ? { sector } : {}), ...(show !== "all" ? { show } : {}), ...patch });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/members${p.size ? `?${p}` : ""}`;
  };
  const chip = (active: boolean) => `rounded-full border px-3 py-1 ${active ? "border-[#1b365d] bg-[#1b365d] text-white" : "bg-white"}`;

  return (
    <div className="space-y-6 p-4 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl bg-gradient-to-br from-surface-low to-surface-mid p-5 md:p-6 shadow-[0px_1px_8px_0px_rgba(0,0,0,0.04)]">
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.66px] text-secondary"><Icon name="groups" className="text-[14px]" />Members & township directory</div>
<h1 className="font-serif text-2xl md:text-3xl font-bold tracking-[-0.5px] text-primary">Members & directory</h1>
          <p className="mt-1 text-sm text-neutral-600">Residents, their print consent, and the telephone directory pages built from them. Emergency contacts are kept here and never printed.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/api/members/csv" className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-2 text-sm">Export CSV</a>
          <AddMemberButton />
        </div>
      </div>

      <dl className="grid gap-3 sm:grid-cols-4">
        {[
          ["Households", all.length, `${sectors.length || "No"} sector${sectors.length === 1 ? "" : "s"}`],
          ["Will print", optedIn.length, "agreed to the directory"],
          ["Opted out", all.length - optedIn.length, "kept, not printed"],
          ["Directory pages", pagesNeeded, `${DIRECTORY_PER_PAGE} per page, ${onLast} on the last`],
        ].map(([k, v, sub]) => (
          <div key={k} className="card p-4">
            <dt className="text-xs uppercase tracking-wide text-neutral-500">{k}</dt>
            <dd className="mt-1 text-2xl font-bold text-primary">{v}</dd>
            <dd className="text-xs text-neutral-500">{sub}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="min-w-0 space-y-3">
          <form action="/members" className="flex flex-wrap items-center gap-2 text-sm">
            {sector && <input type="hidden" name="sector" value={sector} />}
            {show !== "all" && <input type="hidden" name="show" value={show} />}
            <input name="q" defaultValue={q} placeholder="Search name, flat, mobile" aria-label="Search members" className="w-64 rounded border px-3 py-1.5" />
            <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5">Search</button>
          </form>
          <nav className="flex flex-wrap gap-2 text-xs" aria-label="Filters">
            <Link href={filterHref({ sector: "" })} className={chip(!sector)}>All sectors</Link>
            {sectors.map((s) => (
              <Link key={s} href={filterHref({ sector: s })} className={chip(sector === s)}>{s}</Link>
            ))}
            <span className="mx-1 border-l" />
            <Link href={filterHref({ show: show === "out" ? "" : "out" })} className={chip(show === "out")}>Opted out</Link>
            <Link href={filterHref({ show: show === "nophone" ? "" : "nophone" })} className={chip(show === "nophone")}>No mobile</Link>
          </nav>
          <div className="overflow-x-auto card">
            <table className="w-full text-sm" aria-label="Members">
              <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-500">
                <tr>
                  <th className="px-3 py-2">Flat</th>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Family</th>
                  <th className="px-3 py-2">Mobile</th>
                  <th className="px-3 py-2">Directory</th>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <MemberRow key={m.id} m={m} origin={origin} orgName={user.org.shortName} />
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-neutral-500">No members match.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-neutral-500">Showing {rows.length} of {all.length}.</p>
        </section>

        <aside className="space-y-4">
          <div className="card p-4">
            <h2 className="font-bold text-primary">Directory in {issue ? `${issue.title} ${issue.year}` : "the issue"}</h2>
            {issue ? (
              <>
                <p className="mt-1 text-sm text-neutral-600">
                  {dirPages.length === pagesNeeded
                    ? `${dirPages.length} directory page${dirPages.length === 1 ? "" : "s"}, matches the roster.`
                    : `The issue has ${dirPages.length} directory page${dirPages.length === 1 ? "" : "s"}; the roster needs ${pagesNeeded}.`}
                </p>
                {firstDir && loaded && (
                  <Link href={`/issues/${issue.id}/pages/${firstDir.id}`} className="mt-3 block w-fit" aria-label="Directory preview">
                    <PageThumb widthPx={240} ctx={{ ...loaded.ctx, pageNumber: firstDir.pageNumber }} page={firstDir} />
                  </Link>
                )}
                <div className="mt-3">
                  <GenerateDirectoryButton issueId={issue.id} disabled={lockedReason} />
                </div>
              </>
            ) : (
              <p className="mt-1 text-sm text-neutral-600">Create an issue to add directory pages.</p>
            )}
          </div>
          <div className="card p-4">
            <h2 className="font-bold text-primary">Residents check their own details</h2>
            <p className="mt-1 text-sm text-neutral-600">
              Each resident gets a private link for 30 days to fix their name, family and mobile, and say yes or no to printing. {selfUpdated} have answered so far.
            </p>
            <div className="mt-3">
              <AllLinksButton missing={missingLinks} />
            </div>
          </div>
          <details className="card p-4">
            <summary className="cursor-pointer font-semibold">Import from CSV</summary>
            <div className="mt-3">
              <ImportMembers />
            </div>
          </details>
        </aside>
      </div>
    </div>
  );
}
