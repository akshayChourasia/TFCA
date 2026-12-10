import type { Metadata } from "next";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { loadIssue } from "@/lib/issue-data";
import { MagazinePage } from "@/templates/MagazinePage";
import { Reader, type ReaderPage } from "./Reader";

export const dynamic = "force-dynamic";

async function published(token: string) {
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(token)) return null;
  return db.query.issues.findFirst({
    where: and(eq(schema.issues.readerToken, token), isNotNull(schema.issues.readerPublishedAt)),
  });
}

export async function generateMetadata(props: PageProps<"/read/[token]">): Promise<Metadata> {
  const issue = await published((await props.params).token);
  return issue ? { title: `${issue.title} ${issue.year}`, robots: { index: false } } : { title: "Not available" };
}

/** Public web reader for a published issue. Unlisted link, no login. */
export default async function ReadPage(props: PageProps<"/read/[token]">) {
  const { token } = await props.params;
  const issue = await published(token);
  if (!issue || issue.deletedAt) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-900 p-4 md:p-8 text-center text-white">
        <div>
          <h1 className="text-xl font-semibold">This magazine isn&apos;t online right now</h1>
          <p className="mt-2 text-sm text-white/70">Ask the magazine team for the current link.</p>
        </div>
      </div>
    );
  }
  const loaded = await loadIssue(issue.orgId, issue.id);
  if (!loaded) notFound();
  await db.update(schema.issues).set({ readerViews: sql`${schema.issues.readerViews} + 1` }).where(eq(schema.issues.id, issue.id));

  const pages: ReaderPage[] = loaded.pages.map((p) => {
    const hidden = p.templateKey === "directory" && !issue.readerIncludeDirectory;
    return {
      number: p.pageNumber,
      title: p.title,
      node: hidden ? (
        <div className="flex h-full w-full flex-col items-center justify-center bg-[#fbf7ef] p-12 text-center" style={{ width: "210mm", height: "297mm" }}>
          <div className="text-2xl md:text-3xl font-semibold text-[#1b365d]">टेलीफोन डायरेक्टरी</div>
          <p className="mt-4 text-xl text-neutral-600">The telephone directory is only in the printed copy, to keep residents&apos; numbers private.</p>
        </div>
      ) : (
        <MagazinePage page={p} ctx={{ ...loaded.ctx, pageNumber: p.pageNumber }} showBleed={false} />
      ),
    };
  });

  return (
    <Reader
      title={`${issue.title} ${issue.year}`}
      orgName={loaded.org.name}
      logoUrl={loaded.org.brand.logoUrl}
      pages={pages}
      contents={loaded.ctx.contents.map((c) => ({ title: c.title, page: c.pageNumber }))}
    />
  );
}
