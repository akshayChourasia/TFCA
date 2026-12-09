"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { publishReader, resetReaderLink, setReaderDirectory, unpublishReader } from "@/app/(studio)/reader-actions";

export type CheckRow = { group: string; level: "error" | "warning"; page: number | null; message: string; href?: string };

/** The preflight list, grouped, with an optional full render check. */
export function PreflightPanel({ issueId, checks, groups }: { issueId: string; checks: CheckRow[]; groups: Record<string, string> }) {
  const [render, setRender] = useState<{ checks: CheckRow[]; ranAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [only, setOnly] = useState<"all" | "error">("all");
  const all = [...checks, ...(render?.checks ?? [])];
  const shown = only === "error" ? all.filter((c) => c.level === "error") : all;
  const errors = all.filter((c) => c.level === "error").length;
  const warnings = all.length - errors;

  async function runFull() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/issues/${issueId}/preflight?mode=print`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({ error: res.statusText }))).error);
      setRender(await res.json());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-5" aria-label="Preflight">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-primary">Preflight</h2>
          <p className={`mt-1 text-sm font-medium ${errors ? "text-rose-700" : warnings ? "text-amber-700" : "text-emerald-700"}`} role="status">
            {errors ? `${errors} to fix before print` : "Ready for print"}
            {warnings ? ` · ${warnings} warning${warnings === 1 ? "" : "s"}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <select aria-label="Show" value={only} onChange={(e) => setOnly(e.target.value as "all" | "error")} className="rounded border px-2 py-1.5">
            <option value="all">All checks</option>
            <option value="error">Only things to fix</option>
          </select>
          <button onClick={runFull} disabled={busy} className="rounded border border-[#1b365d] px-3 py-1.5 text-[#1b365d] disabled:opacity-50">
            {busy ? "Checking every page…" : render ? "Run full check again" : "Run full check (fonts, text fit, image dpi)"}
          </button>
        </div>
      </div>
      {render && (
        <p className="mt-2 text-xs text-neutral-500">
          Full check ran at {new Date(render.ranAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}: {render.checks.length ? `${render.checks.length} layout issue${render.checks.length === 1 ? "" : "s"}` : "fonts loaded, all text fits, images sharp"}.
        </p>
      )}
      {error && <div className="mt-2 rounded bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">{error}</div>}
      <div className="mt-4 space-y-4">
        {Object.entries(groups).map(([g, label]) => {
          const items = shown.filter((c) => c.group === g);
          const total = all.filter((c) => c.group === g);
          if (g === "render" && !render) return null;
          return (
            <div key={g} role="group" aria-label={label}>
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <span className={total.some((c) => c.level === "error") ? "text-rose-700" : total.length ? "text-amber-600" : "text-emerald-700"} aria-hidden>
                  {total.some((c) => c.level === "error") ? "✕" : total.length ? "!" : "✓"}
                </span>
                {label}
                <span className="font-normal text-neutral-500">{total.length ? `${total.length}` : "all clear"}</span>
              </h3>
              {items.length > 0 && (
                <ul className="mt-1 space-y-1 pl-6 text-sm">
                  {items.map((c, i) => (
                    <li key={i} className="flex flex-wrap items-baseline gap-x-2">
                      <span className={c.level === "error" ? "text-rose-700" : "text-amber-700"}>
                        {c.page ? `Page ${c.page}: ` : ""}
                        {c.message}
                      </span>
                      {c.href && (
                        <Link href={c.href} className="text-xs text-[#006398] underline">Fix</Link>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Publish the issue online and share it with a QR code. */
export function ReaderPanel(props: {
  issueId: string;
  origin: string;
  orgName: string;
  title: string;
  token: string | null;
  published: boolean;
  includeDirectory: boolean;
  views: number;
  qr: string | null;
  canPublish: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [withDir, setWithDir] = useState(props.includeDirectory);
  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError((e as Error).message);
      }
    });
  const url = props.token ? `${props.origin}/read/${props.token}` : null;
  const wa = url ? `https://wa.me/?text=${encodeURIComponent(`${props.title} is out! Read the ${props.orgName} magazine online: ${url}`)}` : "";
  return (
    <section className="card p-5" aria-label="Web reader">
      <h2 className="text-lg font-bold text-primary">Web reader</h2>
      <p className="mt-1 text-sm text-neutral-600">An unlisted page that flips like the magazine, on any phone. Print the QR code on the back cover or a poster at the gate.</p>
      {props.published && url ? (
        <div className="mt-4 flex flex-wrap items-start gap-5">
          {props.qr && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={props.qr} alt="QR code for the web reader" width={140} height={140} className="rounded border" />
          )}
          <div className="min-w-0 flex-1 space-y-2 text-sm">
            <div className="font-medium text-emerald-800">● Online · {props.views} view{props.views === 1 ? "" : "s"}</div>
            <a href={url} target="_blank" rel="noreferrer" className="block break-all text-[#006398] underline">{url}</a>
            <div className="flex flex-wrap gap-2">
              <button
                className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-2 py-1"
                onClick={async () => {
                  await navigator.clipboard.writeText(url);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? "Copied" : "Copy link"}
              </button>
              <a href={wa} target="_blank" rel="noreferrer" className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-2 py-1 text-emerald-700">Share on WhatsApp</a>
              {props.qr && (
                <a href={props.qr} download={`${props.title}-QR.png`} className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-2 py-1">Download QR</a>
              )}
            </div>
            {props.canPublish && (
              <div className="flex flex-wrap gap-3 border-t pt-2 text-xs">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={withDir}
                    disabled={pending}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setWithDir(on);
                      run(async () => {
                        try {
                          await setReaderDirectory(props.issueId, on);
                        } catch (err) {
                          setWithDir(!on);
                          throw err;
                        }
                      });
                    }}
                  />
                  Show the telephone directory online (has residents&apos; mobiles)
                </label>
                <button className="text-neutral-600 underline" disabled={pending} onClick={() => run(() => resetReaderLink(props.issueId))}>New link</button>
                <button className="text-rose-700 underline" disabled={pending} onClick={() => run(() => unpublishReader(props.issueId))}>Take offline</button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-4 text-sm">
          <p className="text-neutral-600">Not online yet. The telephone directory stays out of the online edition unless you turn it on.</p>
          {props.canPublish && (
            <button disabled={pending} onClick={() => run(() => publishReader(props.issueId))} className="mt-2 rounded bg-[#1b365d] px-3 py-2 font-semibold text-white disabled:opacity-50">
              {pending ? "Publishing…" : props.token ? "Put back online" : "Publish online"}
            </button>
          )}
        </div>
      )}
      {error && <div className="mt-2 rounded bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">{error}</div>}
    </section>
  );
}
