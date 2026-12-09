"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

export type ShellIssue = {
  id: string;
  title: string;
  year: number;
  pageCount: number;
  status: string;
  readOnly: string | null;
  /** The next open deadline, for the status strip. */
  next?: { title: string; label: string; tone: "overdue" | "soon" | "later" | "done" } | null;
};
export type NavItem = { href: string | null; label: string; group: string };

const ISSUE_PATH = /^\/issues\/([0-9a-f-]{36})/;

/** Issue shown in the top bar: the one in the URL, else the newest active issue. */
function useCurrentIssue(issues: ShellIssue[]) {
  const pathname = usePathname();
  const id = ISSUE_PATH.exec(pathname)?.[1];
  return { pathname, issue: issues.find((i) => i.id === id) ?? issues[0] ?? null, inIssue: !!id };
}

/** Any issue counts as the same place, so "Budget & printing" stays lit on every issue's budget. */
const shape = (p: string) => p.replace(/\/issues\/[0-9a-f-]{36}/i, "/issues/:id");

export function Sidebar({ items, orgName }: { items: NavItem[]; orgName: string }) {
  const pathname = shape(usePathname());
  const groups = [...new Set(items.map((i) => i.group))];
  // The most specific link that matches is the active one.
  const active = items
    .filter((i) => i.href && pathname.startsWith(shape(i.href)))
    .sort((a, b) => shape(b.href!).length - shape(a.href!).length)[0]?.href;
  return (
    <nav className="flex flex-col gap-4 p-3 text-sm">
      <div className="px-3 pt-2">
        <div className="text-[11px] uppercase tracking-widest text-white/50">Magazine Studio</div>
        <div className="mt-1 font-semibold leading-tight">{orgName}</div>
      </div>
      {groups.map((g) => (
        <div key={g}>
          <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-widest text-white/50">{g}</div>
          {items
            .filter((i) => i.group === g)
            .map((i) =>
              i.href ? (
                <Link
                  key={i.label}
                  href={i.href}
                  className={`block rounded px-3 py-1.5 ${i.href === active ? "bg-white/15 font-semibold" : "hover:bg-white/10"}`}
                  aria-current={i.href === active ? "page" : undefined}
                >
                  {i.label}
                </Link>
              ) : (
                <span key={i.label} className="block rounded px-3 py-1.5 text-white/40" title="Coming in a later release">
                  {i.label} <span className="text-[10px] uppercase">soon</span>
                </span>
              ),
            )}
        </div>
      ))}
    </nav>
  );
}

/** Search everything; press / to jump here from anywhere. */
function SearchBox() {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
      if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const q = ref.current?.value.trim();
        if (q) router.push(`/search?q=${encodeURIComponent(q)}`);
      }}
    >
      <input
        ref={ref}
        type="search"
        aria-label="Search everything"
        placeholder="Search…  /"
        className="w-52 rounded border bg-neutral-50 px-3 py-1.5 text-sm focus:w-72 focus:bg-white"
      />
    </form>
  );
}

export function TopBar({ issues, canExport }: { issues: ShellIssue[]; canExport: boolean }) {
  const router = useRouter();
  const { issue } = useCurrentIssue(issues);
  const btn = "rounded border bg-white px-3 py-1.5 text-sm font-medium hover:bg-neutral-50";
  return (
    <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3 border-b bg-white/95 px-6 py-2.5 backdrop-blur">
      <SearchBox />
      {issue ? (
        <>
          <select
            aria-label="Issue"
            value={issue.id}
            onChange={(e) => router.push(`/issues/${e.target.value}`)}
            className="rounded border bg-[#eef3fb] px-2 py-1.5 text-sm font-semibold text-[#1d2b4f]"
          >
            {issues.map((i) => (
              <option key={i.id} value={i.id}>
                {i.title} {i.year}
              </option>
            ))}
          </select>
          <span className={`rounded px-2 py-1 text-xs font-semibold ${issue.pageCount % 4 === 0 ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>
            {issue.pageCount} pages{issue.pageCount % 4 === 0 ? " · multiple of 4" : ` · add ${4 - (issue.pageCount % 4)}`}
          </span>
          {issue.readOnly && <span className="rounded bg-neutral-800 px-2 py-1 text-xs font-semibold text-white">{issue.readOnly}</span>}
          <div className="ml-auto flex gap-2">
            <Link className={btn} href={`/issues/${issue.id}/preview`}>Preview</Link>
            {canExport && <Link className={btn} href={`/issues/${issue.id}/export`}>Preflight</Link>}
            {canExport && (
              <Link className="rounded bg-[#1d2b4f] px-3 py-1.5 text-sm font-semibold text-white" href={`/issues/${issue.id}/export`}>
                Export PDF
              </Link>
            )}
          </div>
        </>
      ) : (
        <span className="text-sm text-neutral-500">No active issue yet</span>
      )}
    </header>
  );
}

/** Facts about the current issue that we actually check. */
export function StatusStrip({ issues }: { issues: ShellIssue[] }) {
  const { issue } = useCurrentIssue(issues);
  if (!issue) return null;
  const ok = issue.pageCount % 4 === 0;
  return (
    <footer className="sticky bottom-0 z-10 flex flex-wrap gap-x-6 gap-y-1 border-t bg-white/95 px-6 py-1.5 text-xs text-neutral-600">
      <span>
        <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${ok ? "bg-emerald-500" : "bg-amber-500"}`} />
        Saddle stitch: {issue.pageCount} pages {ok ? "(multiple of 4)" : `(needs ${4 - (issue.pageCount % 4)} more)`}
      </span>
      <span>Bleed: 3 mm</span>
      <span>Print PDF: CMYK, PDF/X-3</span>
      {issue.next && (
        <Link href={`/issues/${issue.id}/schedule`} className={`hover:underline ${issue.next.tone === "overdue" ? "font-semibold text-rose-700" : issue.next.tone === "soon" ? "text-amber-800" : ""}`}>
          Next: {issue.next.title} · {issue.next.label}
        </Link>
      )}
      <span className="ml-auto">
        {issue.title} {issue.year}
      </span>
    </footer>
  );
}
