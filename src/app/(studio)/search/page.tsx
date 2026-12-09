import Link from "next/link";
import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { templateByKey } from "@/templates";

export const dynamic = "force-dynamic";

const LIMIT = 8;
/** ILIKE pattern with the user's % and _ taken literally. */
const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

type Hit = { href: string; title: string; sub?: string };

/** Pulls a short piece of text around the match. */
function snippet(text: string, q: string) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return undefined;
  const from = Math.max(0, i - 40);
  return `${from ? "…" : ""}${text.slice(from, i + q.length + 60).replace(/\s+/g, " ")}${i + q.length + 60 < text.length ? "…" : ""}`;
}

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const user = await requireUser();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const org = user.org.id;
  const groups: { key: string; label: string; hits: Hit[] }[] = [];

  if (q.length >= 2) {
    const p = like(q);
    const number = /^#?(\d{1,5})$/.exec(q)?.[1];
    const [issues, pageRows, entries, members, advertisers, photos] = await Promise.all([
      db.query.issues.findMany({
        where: and(eq(schema.issues.orgId, org), isNull(schema.issues.deletedAt), or(ilike(schema.issues.title, p), sql`${schema.issues.year}::text = ${q}`, ilike(schema.issues.editionLabel, p))),
        orderBy: desc(schema.issues.year),
        limit: LIMIT,
      }),
      db
        .select({ id: schema.pages.id, issueId: schema.pages.issueId, position: schema.pages.position, templateKey: schema.pages.templateKey, data: schema.pages.data, section: schema.pages.section, year: schema.issues.year })
        .from(schema.pages)
        .innerJoin(schema.issues, eq(schema.issues.id, schema.pages.issueId))
        .where(and(eq(schema.pages.orgId, org), isNull(schema.issues.deletedAt), or(sql`${schema.pages.data}::text ilike ${p}`, sql`${schema.pages.boxes}::text ilike ${p}`, ilike(schema.pages.section, p))))
        .orderBy(desc(schema.issues.year), schema.pages.position)
        .limit(LIMIT),
      can(user.role, "pages.edit")
        ? db.query.contentItems.findMany({
            where: and(
              eq(schema.contentItems.orgId, org),
              or(
                ilike(schema.contentItems.title, p),
                ilike(schema.contentItems.body, p),
                ilike(schema.contentItems.authorName, p),
                ilike(schema.contentItems.unit, p),
                ...(number ? [eq(schema.contentItems.number, Number(number))] : []),
              ),
            ),
            orderBy: desc(schema.contentItems.createdAt),
            limit: LIMIT,
          })
        : [],
      can(user.role, "members.manage")
        ? db.query.members.findMany({
            where: and(eq(schema.members.orgId, org), or(ilike(schema.members.name, p), ilike(schema.members.nameHi, p), ilike(schema.members.unit, p), ilike(schema.members.phone, p), ilike(schema.members.household, p))),
            limit: LIMIT,
          })
        : [],
      can(user.role, "ads.manage")
        ? db.query.advertisers.findMany({
            where: and(eq(schema.advertisers.orgId, org), or(ilike(schema.advertisers.businessName, p), ilike(schema.advertisers.contactName, p), ilike(schema.advertisers.phone, p), ilike(schema.advertisers.category, p))),
            limit: LIMIT,
          })
        : [],
      can(user.role, "pages.edit")
        ? db.query.mediaAssets.findMany({
            where: and(eq(schema.mediaAssets.orgId, org), or(ilike(schema.mediaAssets.fileName, p), ilike(schema.mediaAssets.caption, p), ilike(schema.mediaAssets.credit, p), sql`array_to_string(${schema.mediaAssets.tags}, ',') ilike ${p}`)),
            limit: LIMIT,
          })
        : [],
    ]);

    groups.push(
      { key: "issues", label: "Issues", hits: issues.map((i) => ({ href: `/issues/${i.id}`, title: `${i.title} ${i.year}`, sub: i.editionLabel ?? undefined })) },
      {
        key: "pages",
        label: "Pages",
        hits: pageRows.map((r) => {
          const tpl = templateByKey(r.templateKey);
          const text = Object.values(r.data).filter((v) => typeof v === "string").join(" · ");
          return { href: `/issues/${r.issueId}/pages/${r.id}`, title: `${r.year} · page ${r.position + 1}: ${tpl.titleOf({ ...tpl.defaults, ...r.data })}`, sub: snippet(text, q) ?? r.section ?? tpl.name };
        }),
      },
      {
        key: "entries",
        label: "Entries",
        hits: entries.map((c) => ({
          href: `/editorial?id=${c.id}`,
          title: `#${String(c.number).padStart(3, "0")} ${c.title}`,
          sub: [c.authorName, c.unit, snippet(c.body, q)].filter(Boolean).join(" · "),
        })),
      },
      {
        key: "members",
        label: "Members",
        hits: members.map((m) => ({ href: `/members?q=${encodeURIComponent(m.unit ?? m.name)}`, title: `${m.name}${m.nameHi ? ` · ${m.nameHi}` : ""}`, sub: [m.unit, m.phone].filter(Boolean).join(" · ") })),
      },
      {
        key: "advertisers",
        label: "Advertisers",
        hits: advertisers.map((a) => ({ href: `/advertisers?q=${encodeURIComponent(a.businessName)}`, title: a.businessName, sub: [a.contactName, a.phone, a.category].filter(Boolean).join(" · ") })),
      },
      { key: "photos", label: "Photos", hits: photos.map((m) => ({ href: `/photos?id=${m.id}`, title: m.caption || m.fileName, sub: m.tags.join(", ") || undefined })) },
    );
  }
  const found = groups.filter((g) => g.hits.length);
  const total = found.reduce((n, g) => n + g.hits.length, 0);

  return (
    <div className="max-w-4xl space-y-5 p-8">
      <form action="/search" role="search" className="flex gap-2">
        <input name="q" defaultValue={q} autoFocus aria-label="Search" placeholder="Search pages, entries, members, advertisers, photos" className="flex-1 rounded border px-3 py-2" />
        <button className="rounded bg-[#1d2b4f] px-4 py-2 font-semibold text-white">Search</button>
      </form>
      {q.length < 2 ? (
        <p className="text-sm text-neutral-600">Type at least two letters. Works in Hindi and English, and with entry numbers like #12, flats like B-204, or mobile numbers.</p>
      ) : !total ? (
        <p className="text-sm text-neutral-600">Nothing found for “{q}”.</p>
      ) : (
        <>
          <p className="text-sm text-neutral-600" role="status">{total} result{total === 1 ? "" : "s"} for “{q}”</p>
          {found.map((g) => (
            <section key={g.key} aria-label={g.label}>
              <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">{g.label}</h2>
              <ul className="divide-y rounded-lg border bg-white">
                {g.hits.map((h, i) => (
                  <li key={i}>
                    <Link href={h.href} className="block px-4 py-2.5 hover:bg-neutral-50">
                      <div className="font-medium">{h.title}</div>
                      {h.sub && <div className="truncate text-xs text-neutral-500">{h.sub}</div>}
                    </Link>
                  </li>
                ))}
              </ul>
              {g.hits.length === LIMIT && <p className="mt-1 text-xs text-neutral-500">Showing the first {LIMIT}. Add more words to narrow it down.</p>}
            </section>
          ))}
        </>
      )}
    </div>
  );
}
