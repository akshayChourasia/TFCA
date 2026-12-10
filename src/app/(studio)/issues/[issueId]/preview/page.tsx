import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { loadIssue } from "@/lib/issue-data";
import { PageThumb } from "@/components/PageThumb";

export const dynamic = "force-dynamic";

/** The whole issue as reader spreads, large, for reading through. */
export default async function PreviewPage(props: PageProps<"/issues/[issueId]/preview">) {
  const { issueId } = await props.params;
  const user = await requireUser();
  const loaded = await loadIssue(user.org.id, issueId);
  if (!loaded) notFound();
  const { issue, pages, ctx } = loaded;
  const spreads: (typeof pages)[] = [];
  if (pages.length) spreads.push([pages[0]]);
  for (let i = 1; i < pages.length; i += 2) spreads.push(pages.slice(i, i + 2));
  const w = 420;
  return (
    <div className="bg-neutral-200 p-4 md:p-8">
      <h1 className="text-xl font-semibold">Preview · {issue.title} {issue.year}</h1>
      <p className="text-sm text-neutral-600">Reader spreads as they will be printed. Page 1 is the cover.</p>
      <div className="mt-6 flex flex-col items-center gap-10">
        {spreads.map((spread, si) => (
          // Side-by-side spreads where there is room; one page under the other on phones and tablets.
          <div key={si} className={`flex flex-col gap-10 xl:flex-row xl:gap-px xl:shadow-lg ${si === 0 ? "xl:ml-[420px]" : ""}`}>
            {spread.map((p) => (
              <div key={p.id} className="relative bg-white shadow-lg max-sm:[zoom:0.8] xl:shadow-none">
                <PageThumb page={p} ctx={{ ...ctx, pageNumber: p.pageNumber }} widthPx={w} />
                <div className="absolute -bottom-6 left-0 right-0 text-center text-xs text-neutral-600">{p.pageNumber}</div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
