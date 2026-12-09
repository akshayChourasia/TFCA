import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { loadIssue } from "@/lib/issue-data";
import { readOnlyReason } from "@/lib/issue-state";
import { PageEditor } from "@/components/PageEditor";
import { SaveAsTemplate } from "@/components/TemplateTools";

export const dynamic = "force-dynamic";

export default async function EditPage(props: PageProps<"/issues/[issueId]/pages/[pageId]">) {
  const { issueId, pageId } = await props.params;
  const user = await requireUser();
  const org = user.org;
  const loaded = await loadIssue(org.id, issueId);
  const page = loaded?.pages.find((p) => p.id === pageId);
  if (!loaded || !page) notFound();
  const idx = loaded.pages.indexOf(page);
  const prev = loaded.pages[idx - 1];
  const next = loaded.pages[idx + 1];
  const readOnly = readOnlyReason(loaded.issue);

  return (
    <div className="p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <Link href={`/issues/${issueId}`} className="text-neutral-500 hover:underline">← Flatplan</Link>
        <span className="hidden text-neutral-300 sm:inline">|</span>
        {prev ? <Link className="hover:underline" href={`/issues/${issueId}/pages/${prev.id}`}>‹ Page {prev.pageNumber}</Link> : null}
        <span className="font-semibold">Page {page.pageNumber}</span>
        {next && <Link className="hover:underline" href={`/issues/${issueId}/pages/${next.id}`}>Page {next.pageNumber} ›</Link>}
        <span className="flex items-center gap-3 sm:ml-auto">
          <Link href={`/activity?entity=${page.id}`} className="text-neutral-600 hover:underline">History</Link>
          {can(user.role, "issues.manage") && page.templateKey !== "ads" && (
            <SaveAsTemplate pageId={page.id} defaultName={page.title || "My template"} free={page.mode === "free"} />
          )}
        </span>
      </div>
      {readOnly && <div className="mt-3 rounded border border-neutral-300 bg-neutral-100 px-4 py-2 text-sm text-neutral-800">{readOnly}</div>}
      <PageEditor
        key={page.id}
        pageId={page.id}
        initial={{ templateKey: page.templateKey, section: page.section, data: page.data, status: page.status }}
        mode={page.mode}
        boxes={page.boxes}
        ctx={{ ...loaded.ctx, pageNumber: page.pageNumber }}
        perms={{ edit: can(user.role, "pages.edit") && !readOnly, approve: can(user.role, "pages.approve") && !readOnly, lock: can(user.role, "pages.lock") && !readOnly }}
      />
    </div>
  );
}
