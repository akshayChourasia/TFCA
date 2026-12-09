import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { Icon } from "@/components/Shell";

export const dynamic = "force-dynamic";

const when = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

export default async function ExportAllPage() {
  const user = await requireUser();
  if (!can(user.role, "team.manage")) return <div className="p-4 md:p-8 text-neutral-600">Only admins can download the full data export.</div>;
  const last = await db.query.activity.findFirst({
    where: and(eq(schema.activity.orgId, user.org.id), eq(schema.activity.kind, "export.all")),
    orderBy: desc(schema.activity.createdAt),
  });
  return (
    <div className="max-w-3xl space-y-5 p-4 md:p-8">
      <div className="rounded-xl bg-gradient-to-br from-surface-low to-surface-mid p-5 md:p-6 shadow-[0px_1px_8px_0px_rgba(0,0,0,0.04)]">
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.66px] text-secondary"><Icon name="download" className="text-[14px]" />Data export</div>
<h1 className="font-serif text-2xl md:text-3xl font-bold tracking-[-0.5px] text-primary">Full data export</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Everything {user.org.name} has in the studio, in one ZIP file you keep. Useful as a yearly backup, when handing over to a new team, or to move to another tool.
        </p>
      </div>
      <section className="card p-5 text-sm">
        <h2 className="font-bold text-primary">What&apos;s inside</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-neutral-700">
          <li>
            <strong>Spreadsheets</strong> (CSV, opens in Excel or Google Sheets): members, entries, advertisers, bookings, invoices, budget, print orders, deadlines, team, activity.
          </li>
          <li>
            <strong>data.json</strong>: every record, including page layouts and templates, for a developer or another tool.
          </li>
          <li>
            <strong>Photos and ad artwork</strong> as uploaded, and the <strong>print PDFs</strong> kept when issues were locked.
          </li>
        </ul>
        <p className="mt-3 text-neutral-600">
          Left out on purpose: passwords, login sessions and private link codes. The file has residents&apos; phone numbers and emergency contacts, so store it somewhere safe.
        </p>
        <a href="/api/export/all" className="mt-4 inline-block rounded bg-[#1b365d] px-4 py-2 font-semibold text-white" download>
          Download full export (ZIP)
        </a>
        <p className="mt-2 text-xs text-neutral-500" role="status">
          {last ? `Last downloaded ${when.format(last.createdAt)} by ${last.userName}.` : "Not downloaded yet."}
        </p>
      </section>
    </div>
  );
}
