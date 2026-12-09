import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { desc, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { loadIssue } from "@/lib/issue-data";
import { stepLabel } from "@/lib/budget";
import { PrintButton } from "@/components/PrintButton";

export const dynamic = "force-dynamic";

const day = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "—");

/** The printer's job sheet: specs, page list and contacts, to send with the print PDF. */
export default async function JobSheetPage(props: PageProps<"/issues/[issueId]/job-sheet">) {
  const { issueId } = await props.params;
  const user = await requireUser();
  if (!can(user.role, "export")) return <div className="p-4 md:p-8 text-neutral-600">Your role can&apos;t see the printer&apos;s job sheet.</div>;
  const loaded = await loadIssue(user.org.id, issueId);
  if (!loaded) notFound();
  const { issue, pages, org } = loaded;
  const order = (
    await db.query.printOrders.findMany({ where: eq(schema.printOrders.issueId, issue.id), orderBy: desc(schema.printOrders.createdAt) })
  ).find((o) => o.status !== "cancelled");
  const specs = order?.specs ?? {};
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const origin = `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
  const readerUrl = issue.readerToken && issue.readerPublishedAt ? `${origin}/read/${issue.readerToken}` : null;
  const qr = readerUrl ? await QRCode.toDataURL(readerUrl, { margin: 1, width: 240 }) : null;
  const fileName = `${org.shortName}-${issue.year}-print-PDFX-CMYK.pdf`;
  const rows: [string, string][] = [
    ["Finished size", `A4, ${issue.trimWidthMm} × ${issue.trimHeightMm} mm`],
    ["Bleed", `${issue.bleedMm} mm on all sides (PDF page ${issue.trimWidthMm + 2 * issue.bleedMm} × ${issue.trimHeightMm + 2 * issue.bleedMm} mm)`],
    ["Pages", `${pages.length} including covers${pages.length % 4 ? " (not a multiple of 4!)" : ""}`],
    ["Binding", specs.binding || "Saddle-stitch (centre stapled)"],
    ["Colour", specs.colour || "Four colour (CMYK) throughout"],
    ["Cover paper", specs.coverPaper || "—"],
    ["Inside paper", specs.innerPaper || "—"],
    ["Finish", specs.finish || "—"],
    ["Copies", order?.copies ? order.copies.toLocaleString("en-IN") : "—"],
    ["File", `${fileName} (PDF/X-3, CMYK, trim and bleed boxes set)`],
  ];
  return (
    <div className="p-4 md:p-8 print:p-0">
      <div className="mb-4 flex justify-end gap-2 print:hidden">
        <PrintButton label="Print or save as PDF" />
      </div>
      <article className="mx-auto max-w-3xl card p-5 md:p-10 text-sm print:border-0 print:p-6" aria-label="Job sheet">
        <div className="flex items-start justify-between gap-6">
          <div>
            <div className="text-xs font-semibold uppercase tracking-widest text-[#8b1e2d]">{org.name}</div>
            <h1 className="mt-1 font-serif text-2xl md:text-3xl font-bold">Print job sheet</h1>
            <p className="mt-1 text-neutral-600">
              {issue.title} {issue.year}
              {issue.editionLabel ? ` · ${issue.editionLabel}` : ""}
            </p>
          </div>
          {qr && (
            <figure className="text-center text-xs text-neutral-500">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt="QR code for the online edition" width={96} height={96} />
              <figcaption>Online edition</figcaption>
            </figure>
          )}
        </div>

        <section className="mt-6 grid gap-6 sm:grid-cols-2">
          <div>
            <h2 className="font-bold text-primary">Printer</h2>
            <p className="mt-1">
              {order?.printer ?? "Not chosen yet"}
              {order?.contactName ? <><br />{order.contactName}</> : null}
              {order?.phone ? <><br />{order.phone}</> : null}
            </p>
            {order && <p className="mt-1 text-neutral-600">Status: {order.status === "cancelled" ? "Cancelled" : stepLabel(order.status)} · Delivery by {day(order.dueOn)}</p>}
          </div>
          <div>
            <h2 className="font-bold text-primary">Magazine team</h2>
            <p className="mt-1">
              {user.name}
              <br />
              {user.phone}
            </p>
          </div>
        </section>

        <table className="mt-6 w-full">
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k} className="border-t">
                <th className="w-40 py-1.5 pr-4 text-left font-medium text-neutral-600">{k}</th>
                <td className="py-1.5">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2 className="mt-8 font-bold text-primary">Page list</h2>
        <table className="mt-2 w-full text-xs" aria-label="Page list">
          <thead className="border-b text-left text-neutral-500">
            <tr>
              <th className="py-1">Page</th>
              <th>Section</th>
              <th>Content</th>
            </tr>
          </thead>
          <tbody>
            {pages.map((p, i) => (
              <tr key={p.id} className="border-b">
                <td className="py-1">{i === 0 ? "1 (front cover)" : i === pages.length - 1 ? `${p.pageNumber} (back cover)` : p.pageNumber}</td>
                <td>{p.section ?? ""}</td>
                <td>{p.title}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {order?.notes && (
          <>
            <h2 className="mt-6 font-bold text-primary">Notes for the printer</h2>
            <p className="mt-1 whitespace-pre-wrap">{order.notes}</p>
          </>
        )}
        <p className="mt-8 text-xs text-neutral-500">Please send a hard proof of the cover and one inside spread before the full run.</p>
      </article>
    </div>
  );
}
