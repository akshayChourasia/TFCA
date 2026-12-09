import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { loadIssue } from "@/lib/issue-data";
import { CHECK_GROUPS, preflightChecks } from "@/lib/preflight";
import { stepLabel } from "@/lib/budget";
import { ExportPanel } from "@/components/ExportPanel";
import { PreflightPanel, ReaderPanel } from "@/components/ExportTools";
import { LockPanel } from "@/components/IssueActions";
import { Icon } from "@/components/Shell";

export const dynamic = "force-dynamic";

export default async function ExportPage(props: PageProps<"/issues/[issueId]/export">) {
  const { issueId } = await props.params;
  const user = await requireUser();
  if (!can(user.role, "export")) return <div className="p-4 md:p-8 text-neutral-600">Your role can&apos;t export PDFs.</div>;
  const loaded = await loadIssue(user.org.id, issueId);
  if (!loaded) notFound();
  const { issue } = loaded;
  const [checks, orders] = await Promise.all([
    preflightChecks(loaded),
    db.query.printOrders.findMany({ where: eq(schema.printOrders.issueId, issue.id), orderBy: desc(schema.printOrders.createdAt) }),
  ]);
  const order = orders.find((o) => o.status !== "cancelled");
  const lockedLabel = issue.lockedAt
    ? issue.lockedAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })
    : null;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const origin = `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https")}://${host}`;
  const published = !!(issue.readerToken && issue.readerPublishedAt);
  const qr = published ? await QRCode.toDataURL(`${origin}/read/${issue.readerToken}`, { margin: 1, width: 600 }) : null;
  const title = `${issue.title} ${issue.year}`;

  return (
    <div className="space-y-6 p-4 md:p-8">
      <div className="rounded-xl bg-gradient-to-br from-surface-low to-surface-mid p-5 md:p-6 shadow-[0px_1px_8px_0px_rgba(0,0,0,0.04)]">
        <Link href={`/issues/${issue.id}`} className="text-sm text-neutral-500 hover:underline">← Flatplan</Link>
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.66px] text-secondary"><Icon name="print" className="text-[14px]" />Preflight & press export</div>
<h1 className="mt-1 font-serif text-2xl md:text-3xl font-bold tracking-[-0.5px] text-primary">Preflight & export · {title}</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Check everything, then send the print PDF and job sheet to the press, and put the issue online for WhatsApp and the QR code.
        </p>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <PreflightPanel issueId={issue.id} checks={checks} groups={CHECK_GROUPS} />
        <div className="space-y-6">
          <section className="card p-5" aria-label="Export PDFs">
            <h2 className="text-lg font-bold text-primary">PDFs</h2>
            <p className="mt-1 mb-3 text-sm text-neutral-600">Print: CMYK PDF/X-3 with 3 mm bleed for the printer. Digital: a smaller RGB PDF for WhatsApp.</p>
            <ExportPanel issueId={issue.id} canOverride={can(user.role, "export.override")} />
          </section>
          <section className="card p-5" aria-label="Printer pack">
            <h2 className="text-lg font-bold text-primary">Printer pack</h2>
            <p className="mt-1 text-sm text-neutral-600">Send the press the print PDF with the job sheet: size, bleed, paper, binding, copies and the page list.</p>
            <div className="mt-3 text-sm">
              {order ? (
                <p>
                  {order.printer} · {order.copies ? `${order.copies.toLocaleString("en-IN")} copies · ` : ""}
                  {order.status === "cancelled" ? "Cancelled" : stepLabel(order.status)}
                </p>
              ) : (
                <p className="text-amber-700">No print order yet. Add the printer on Budget & printing so the job sheet has paper and copies.</p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                <Link href={`/issues/${issue.id}/job-sheet`} className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5">Open job sheet</Link>
                {can(user.role, "budget.manage") && (
                  <Link href={`/issues/${issue.id}/budget`} className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5">Print order</Link>
                )}
                {order?.phone && (
                  <a
                    className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5 text-emerald-700"
                    target="_blank"
                    rel="noreferrer"
                    href={`https://wa.me/91${order.phone.replace(/\D/g, "").slice(-10)}?text=${encodeURIComponent(`Namaste, the print PDF and job sheet for ${title} (${loaded.pages.length} pages) are ready. Sending them now.`)}`}
                  >
                    Message printer
                  </a>
                )}
              </div>
            </div>
          </section>
          <ReaderPanel
            issueId={issue.id}
            origin={origin}
            orgName={user.org.shortName}
            title={title}
            token={issue.readerToken}
            published={published}
            includeDirectory={issue.readerIncludeDirectory}
            views={issue.readerViews}
            qr={qr}
            canPublish
          />
          <LockPanel
            issueId={issue.id}
            locked={!!issue.lockedAt}
            lockedLabel={lockedLabel}
            hasPrinted={!!issue.printedPdf}
            canLock={can(user.role, "pages.lock")}
            canOverride={can(user.role, "export.override")}
          />
        </div>
      </div>
    </div>
  );
}
