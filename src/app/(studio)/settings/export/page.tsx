import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";

export const dynamic = "force-dynamic";

const when = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

export default async function ExportAllPage() {
  const user = await requireUser();
  if (!can(user.role, "team.manage")) return <div className="p-8 text-neutral-600">Only admins can download the full data export.</div>;
  const last = await db.query.activity.findFirst({
    where: and(eq(schema.activity.orgId, user.org.id), eq(schema.activity.kind, "export.all")),
    orderBy: desc(schema.activity.createdAt),
  });
  return (
    <div className="max-w-3xl space-y-5 p-8">
      <div>
        <h1 className="text-2xl font-semibold">Full data export</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Everything {user.org.name} has in the studio, in one ZIP file you keep. Useful as a yearly backup, when handing over to a new team, or to move to another tool.
        </p>
      </div>
      <section className="rounded-lg border bg-white p-5 text-sm">
        <h2 className="font-semibold">What&apos;s inside</h2>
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
        <a href="/api/export/all" className="mt-4 inline-block rounded bg-[#1d2b4f] px-4 py-2 font-semibold text-white" download>
          Download full export (ZIP)
        </a>
        <p className="mt-2 text-xs text-neutral-500" role="status">
          {last ? `Last downloaded ${when.format(last.createdAt)} by ${last.userName}.` : "Not downloaded yet."}
        </p>
      </section>
    </div>
  );
}
