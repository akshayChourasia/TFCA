import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { loadIssue } from "@/lib/issue-data";
import { ExportPanel } from "@/components/ExportPanel";
import { LockPanel } from "@/components/IssueActions";

export const dynamic = "force-dynamic";

export default async function ExportPage(props: PageProps<"/issues/[issueId]/export">) {
  const { issueId } = await props.params;
  const user = await requireUser();
  if (!can(user.role, "export")) return <div className="p-8 text-neutral-600">Your role can&apos;t export PDFs.</div>;
  const loaded = await loadIssue(user.org.id, issueId);
  if (!loaded) notFound();
  const { issue } = loaded;
  const lockedLabel = issue.lockedAt
    ? issue.lockedAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })
    : null;
  return (
    <div className="p-8 max-w-4xl space-y-6">
      <div>
        <Link href={`/issues/${issue.id}`} className="text-sm text-neutral-500 hover:underline">← Flatplan</Link>
        <h1 className="mt-1 text-2xl font-semibold">Preflight & export · {issue.title} {issue.year}</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Print: CMYK PDF/X-3 with 3 mm bleed for the printer. Digital: a smaller RGB PDF for WhatsApp.
        </p>
      </div>
      <div className="rounded-lg border bg-white p-5">
        <ExportPanel issueId={issue.id} canOverride={can(user.role, "export.override")} />
      </div>
      <LockPanel
        issueId={issue.id}
        locked={!!issue.lockedAt}
        lockedLabel={lockedLabel}
        hasPrinted={!!issue.printedPdf}
        canLock={can(user.role, "pages.lock")}
        canOverride={can(user.role, "export.override")}
      />
    </div>
  );
}
