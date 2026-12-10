"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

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
export type NavItem = { href: string | null; label: string; icon: string; more?: boolean };

const ISSUE_PATH = /^\/issues\/([0-9a-f-]{36})/;

/** Issue shown in the top bar: the one in the URL, else the newest active issue. */
function useCurrentIssue(issues: ShellIssue[]) {
  const pathname = usePathname();
  const id = ISSUE_PATH.exec(pathname)?.[1];
  return { pathname, issue: issues.find((i) => i.id === id) ?? issues[0] ?? null, inIssue: !!id };
}

/** Any issue counts as the same place, so "Budget & printing" stays lit on every issue's budget. */
const shape = (p: string) => p.replace(/\/issues\/[0-9a-f-]{36}/i, "/issues/:id");

export function Icon({ name, className = "", fill }: { name: string; className?: string; fill?: boolean }) {
  return (
    <span aria-hidden className={`icon ${fill ? "icon-fill" : ""} ${className}`}>
      {name}
    </span>
  );
}

export function Sidebar({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const pathname = shape(usePathname());
  // The most specific link that matches is the active one.
  const active = items
    .filter((i) => i.href && pathname.startsWith(shape(i.href)))
    .sort((a, b) => shape(b.href!).length - shape(a.href!).length)[0]?.href;
  const link = (i: NavItem) => {
    const on = i.href === active;
    const size = i.more ? "text-[13px] leading-5 py-1.5" : on ? "text-base leading-6 py-2" : "text-sm leading-5 py-2";
    return i.href ? (
      <Link
        key={i.label}
        href={i.href}
        onClick={onNavigate}
        className={`flex items-center gap-2 rounded px-2 ${size} ${
          on ? "bg-primary-container font-bold text-white shadow-sm" : "font-semibold text-ink-muted hover:bg-surface-high hover:text-ink"
        }`}
        aria-current={on ? "page" : undefined}
      >
        <Icon name={i.icon} fill={on} className={i.more ? "text-[16px]" : "text-[18px]"} />
        {i.label}
      </Link>
    ) : (
      <span key={i.label} className={`flex items-center gap-2 rounded px-2 ${size} font-semibold text-ink-muted/50`} title="Create an issue first">
        <Icon name={i.icon} className="text-[18px]" />
        {i.label}
      </span>
    );
  };
  const more = items.filter((i) => i.more);
  return (
    <nav className="flex flex-col gap-1 px-2" aria-label="Studio" data-tour={onNavigate ? undefined : "nav"}>
      {items.filter((i) => !i.more).map(link)}
      {more.length > 0 && (
        <>
          <div className="mt-4 px-2 pb-1 text-[11px] font-bold uppercase tracking-[0.6px] text-ink-muted/70">More tools</div>
          {more.map(link)}
        </>
      )}
    </nav>
  );
}

/** Phone and tablet menu: a button in the top bar that slides the studio navigation in from the left. */
export function MobileNav({ items, role, footer }: { items: NavItem[]; role: string; footer: React.ReactNode }) {
  // Remember where the menu was opened, so moving to another page closes it.
  const pathname = usePathname();
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const setOpen = (v: boolean) => setOpenAt(v ? pathname : null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenAt(null);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);
  return (
    <>
      <button
        type="button"
        aria-label="Open menu"
        data-tour="nav"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="-ml-1 flex size-10 shrink-0 items-center justify-center rounded-lg text-primary hover:bg-surface-high lg:hidden"
      >
        <Icon name="menu" className="text-[24px]" />
      </button>
      {/* Rendered on <body>: the top bar's backdrop blur would otherwise trap the fixed drawer inside the bar. */}
      {open &&
        createPortal(
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[min(20rem,85vw)] flex-col gap-4 overflow-y-auto bg-surface-low py-4 shadow-xl">
            <div className="flex items-center justify-between px-4">
              <span className="text-xs font-bold uppercase tracking-[0.6px] text-ink-muted">Editorial desk</span>
              <span className="flex items-center gap-2">
                <span className="rounded-sm bg-surface-high px-1.5 py-0.5 text-[11px] font-bold text-ink-muted">{role}</span>
                <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="flex size-9 items-center justify-center rounded-lg hover:bg-surface-high">
                  <Icon name="close" className="text-[22px]" />
                </button>
              </span>
            </div>
            <Sidebar items={items} onNavigate={() => setOpen(false)} />
            <div className="mt-auto">{footer}</div>
          </div>
        </div>
          ,
          document.body,
        )}
    </>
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
      data-tour="search"
      className="hidden md:block"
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
        className="w-40 rounded bg-surface-mid px-3 py-1.5 text-sm placeholder:text-ink-muted/70 outline-none focus:w-64 focus:bg-white focus:ring-2 focus:ring-secondary-container"
      />
    </form>
  );
}

const badge = "whitespace-nowrap rounded-sm px-1.5 py-0.5 text-[11px] font-bold leading-[14px] tracking-[0.3px]";

export function TopBar(props: {
  issues: ShellIssue[];
  canExport: boolean;
  orgName: string;
  user: { name: string; role: string };
  menu: React.ReactNode;
  /** The phone menu button; rendered first in the bar. */
  mobileNav?: React.ReactNode;
}) {
  const { issues, canExport } = props;
  const router = useRouter();
  const { issue } = useCurrentIssue(issues);
  const btn = "flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded bg-surface-high px-2.5 py-1.5 text-sm font-semibold text-ink hover:bg-surface-highest";
  const initials = props.user.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 bg-[rgba(248,249,255,0.9)] pl-3 pr-3 shadow-[0px_1px_8px_0px_rgba(0,0,0,0.04)] backdrop-blur-[24px] sm:gap-4 md:h-16 md:pl-6 md:pr-5">
      {props.mobileNav}
      <div className="hidden min-w-0 shrink-0 leading-tight 2xl:block">
        <div className="text-sm font-bold tracking-[-0.35px] text-primary">{props.orgName}</div>
        <div className="text-[11px] font-medium text-ink-muted">Magazine Studio</div>
      </div>
      {issue ? (
        <div className="flex min-w-0 items-center gap-2 rounded-lg bg-surface-mid px-2 py-1" data-tour="issue">
          <select
            aria-label="Issue"
            value={issue.id}
            onChange={(e) => router.push(`/issues/${e.target.value}`)}
            className="min-w-0 max-w-28 cursor-pointer truncate bg-transparent text-sm font-semibold text-primary outline-none sm:max-w-64"
          >
            {issues.map((i) => (
              <option key={i.id} value={i.id}>
                {i.title} {i.year}
              </option>
            ))}
          </select>
          <span className={`${badge} hidden sm:inline ${issue.pageCount % 4 === 0 ? "bg-secondary-container text-[#00476e]" : "bg-tertiary-fixed text-[#2f1500]"}`}>
            {issue.pageCount} pgs{issue.pageCount % 4 === 0 ? "" : ` · add ${4 - (issue.pageCount % 4)}`}
          </span>
          {issue.pageCount % 4 === 0 && <span className={`${badge} hidden bg-surface-highest text-secondary xl:inline`}>✓ 4n valid</span>}
          {issue.readOnly && <span className={`${badge} hidden bg-ink text-white sm:inline`}>{issue.readOnly}</span>}
        </div>
      ) : (
        <span className="truncate text-sm text-ink-muted">No active issue yet</span>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
        <SearchBox />
        <Link href="/search" aria-label="Search" data-tour="search" className="flex size-9 items-center justify-center rounded text-ink hover:bg-surface-high md:hidden">
          <Icon name="search" className="text-[20px]" />
        </Link>
        {issue && (
          <>
            <Link className={btn} href={`/issues/${issue.id}/preview`} aria-label="Preview" data-tour="preview">
              <Icon name="visibility" className="text-[16px]" />
              <span className="hidden sm:inline">Preview</span>
            </Link>
            {canExport && (
              <Link className={`${btn} hidden md:flex`} href={`/issues/${issue.id}/export`}>
                <Icon name="fact_check" className="text-[16px]" />
                Preflight
              </Link>
            )}
            {canExport && (
              <Link aria-label="Export PDF" data-tour="export" className="flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded bg-primary-container px-2.5 py-1.5 text-sm font-semibold text-white hover:bg-primary" href={`/issues/${issue.id}/export`}>
                <Icon name="picture_as_pdf" className="text-[16px]" />
                <span className="hidden sm:inline">Export PDF</span>
              </Link>
            )}
          </>
        )}
        <details className="group relative sm:ml-2" data-tour="user">
          <summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
            <span className="hidden text-right leading-tight xl:block">
              <span className="block text-sm font-bold text-ink">{props.user.name}</span>
              <span className="block text-[11px] font-bold text-ink-muted">{props.user.role}</span>
            </span>
            <span className="flex size-8 items-center justify-center rounded-xl bg-primary-container text-xs font-bold text-white ring-2 ring-surface-highest">
              {initials}
            </span>
          </summary>
          <div className="absolute right-0 top-10 z-30 w-48 rounded-lg bg-white p-2 text-sm shadow-lg ring-1 ring-outline-variant/40">
            <div className="px-2 pb-2 xl:hidden">
              <div className="font-bold">{props.user.name}</div>
              <div className="text-xs text-ink-muted">{props.user.role}</div>
            </div>
            {props.menu}
          </div>
        </details>
      </div>
    </header>
  );
}

const dot = <span className="text-outline-variant">•</span>;

/** Facts about the current issue that we actually check. */
export function StatusStrip({ issues }: { issues: ShellIssue[] }) {
  const { issue } = useCurrentIssue(issues);
  if (!issue) return null;
  const ok = issue.pageCount % 4 === 0;
  return (
    <footer className="sticky bottom-0 z-10 flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 bg-[rgba(239,244,255,0.95)] px-4 py-1.5 text-[11px] font-semibold text-ink shadow-[0px_-1px_6px_0px_rgba(0,0,0,0.03)] backdrop-blur-[12px]">
      <span className="flex items-center gap-1.5">
        <span className={`inline-block size-2 rounded-full ${ok ? "bg-secondary" : "bg-tertiary"}`} />
        Saddle stitch: <b className="text-ink-muted">{issue.pageCount} pages {ok ? "(multiple of 4)" : `(needs ${4 - (issue.pageCount % 4)} more)`}</b>
      </span>
      <span className="hidden md:contents">
        {dot}
        <span>
          Bleed: <b className="text-ink-muted">3 mm</b>
        </span>
        {dot}
        <span>
          Print PDF: <b className="text-ink-muted">CMYK, PDF/X-3</b>
        </span>
      </span>
      {issue.next && (
        <>
          {dot}
          <Link href={`/issues/${issue.id}/schedule`} className={`hover:underline ${issue.next.tone === "overdue" ? "font-bold text-danger" : issue.next.tone === "soon" ? "text-[#8a4a00]" : ""}`}>
            Next: {issue.next.title} · {issue.next.label}
          </Link>
        </>
      )}
      <span className="ml-auto hidden items-center gap-1.5 text-ink-muted sm:flex">
        <Icon name="menu_book" className="text-[14px] text-secondary" />
        {issue.title} {issue.year}
      </span>
    </footer>
  );
}
