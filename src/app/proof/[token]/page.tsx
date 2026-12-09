import { and, eq, gt } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { loadIssue } from "@/lib/issue-data";
import { SLOT_LABELS, artworkDpi, inr } from "@/lib/money";
import { PageThumb } from "@/components/PageThumb";
import { ProofForm } from "./ProofForm";

export const dynamic = "force-dynamic";

const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

/** Public proof page an advertiser opens from WhatsApp to approve their ad. No login. */
export default async function ProofPage(props: PageProps<"/proof/[token]">) {
  const { token } = await props.params;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) notFound();
  const booking = await db.query.adBookings.findFirst({
    where: and(eq(schema.adBookings.proofToken, token), gt(schema.adBookings.proofExpiresAt, new Date())),
  });
  if (!booking) {
    return (
      <Shell>
        <h1 className="text-xl font-semibold">This proof link has expired</h1>
        <p className="mt-2 text-sm text-neutral-600">Please ask the magazine team to send you a new link.</p>
      </Shell>
    );
  }
  const [org, advertiser, loaded] = await Promise.all([
    db.query.organizations.findFirst({ where: eq(schema.organizations.id, booking.orgId) }),
    db.query.advertisers.findFirst({ where: eq(schema.advertisers.id, booking.advertiserId) }),
    loadIssue(booking.orgId, booking.issueId),
  ]);
  if (!org || !advertiser || !loaded) notFound();
  const page = booking.pageId ? loaded.pages.find((p) => p.id === booking.pageId) : undefined;
  // Show the whole page only when no other advertiser's artwork is on it.
  const slots = (Array.isArray(page?.data.slots) ? page.data.slots : []) as { bookingId?: string; artwork?: string }[];
  const pageIsOnlyThis = !!page && slots.every((sl) => sl.bookingId === booking.id || !sl.artwork);
  const dpi = artworkDpi(booking.slot, booking.artworkWidthPx);

  return (
    <Shell>
      <div className="text-xs font-semibold uppercase tracking-widest text-[#8b1e2d]">{org.shortName} · ad proof</div>
      <h1 className="mt-1 text-2xl font-semibold">{advertiser.businessName}</h1>
      <p className="mt-1 text-sm text-neutral-600">
        {SLOT_LABELS[booking.slot]}
        {page ? ` · page ${page.pageNumber}` : ""} · {loaded.issue.title} {loaded.issue.year}
        {booking.priceInr > 0 ? ` · ${inr(booking.priceInr)}` : ""}
      </p>

      <div className="relative mt-5 flex justify-center rounded-lg bg-neutral-100 p-4">
        {page && pageIsOnlyThis ? (
          <PageThumb widthPx={340} ctx={{ ...loaded.ctx, pageNumber: page.pageNumber }} page={page} />
        ) : booking.artworkUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={booking.artworkUrl} alt={`Ad artwork for ${advertiser.businessName}`} className="max-h-[480px] max-w-full shadow" />
        ) : null}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
          <span className="rotate-[-30deg] text-6xl font-black tracking-widest text-rose-600/25">PROOF</span>
        </div>
      </div>
      <p className="mt-2 text-xs text-neutral-500">
        Colours on screen look brighter than on paper. Please check spellings, phone numbers and your address carefully.
        {dpi !== null && dpi < 250 ? " Your image may print slightly soft; a larger file would print sharper." : ""}
      </p>

      <div className="mt-5 border-t pt-5">
        {booking.proofDecision ? (
          <div className={`rounded-lg p-4 text-sm ${booking.proofDecision === "approved" ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"}`} role="status">
            <div className="font-semibold">
              {booking.proofDecision === "approved" ? "✓ Approved for print. धन्यवाद!" : "Changes requested. The team will send a new proof."}
            </div>
            <div className="mt-1">
              {booking.proofByName}
              {booking.proofDecidedAt ? `, ${when.format(booking.proofDecidedAt)}` : ""}
            </div>
            {booking.proofComment && <div className="mt-2 whitespace-pre-wrap">“{booking.proofComment}”</div>}
            <p className="mt-2 text-xs opacity-80">Need to change something? Message the magazine team.</p>
          </div>
        ) : (
          <ProofForm token={token} />
        )}
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[var(--background)] px-4 py-8">
      <div className="mx-auto max-w-xl rounded-xl border bg-white p-6 shadow-sm sm:p-8">{children}</div>
    </div>
  );
}
