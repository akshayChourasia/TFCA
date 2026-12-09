import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { SubmitForm } from "./SubmitForm";

export const dynamic = "force-dynamic";

/** Public page residents use to send content for the magazine. No login. */
export default async function SubmitPage(props: PageProps<"/submit/[org]">) {
  const { org: slug } = await props.params;
  const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.slug, slug) });
  if (!org) notFound();
  const issue = await db.query.issues.findFirst({
    where: eq(schema.issues.orgId, org.id),
    orderBy: (t, { desc }) => [desc(t.year)],
  });
  return (
    <div className="min-h-screen bg-[var(--background)] px-4 py-8">
      <div className="mx-auto max-w-xl rounded-xl border bg-white p-6 shadow-sm sm:p-8">
        <div className="text-xs font-semibold uppercase tracking-widest text-[#8b1e2d]">{org.shortName}</div>
        <h1 className="mt-1 text-2xl font-semibold">
          {issue ? `${issue.title} ${issue.year}` : "Magazine"}: अपनी रचना भेजें
        </h1>
        <p className="mt-2 text-sm text-neutral-600">
          Send a story, memory, poem, article, your child&apos;s drawing, or photos for the township magazine. The editorial team reads
          every entry and will contact you on WhatsApp if it is selected.
        </p>
        <SubmitForm slug={org.slug} />
      </div>
    </div>
  );
}
