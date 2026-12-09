import { and, eq, gt } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { SelfUpdateForm } from "./SelfUpdateForm";

export const dynamic = "force-dynamic";

const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

/** Private page a resident opens from WhatsApp to check their directory entry. No login. */
export default async function UpdatePage(props: PageProps<"/update/[token]">) {
  const { token } = await props.params;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) notFound();
  const m = await db.query.members.findFirst({
    where: and(eq(schema.members.updateToken, token), gt(schema.members.updateTokenExpiresAt, new Date())),
  });
  if (!m) {
    return (
      <Shell>
        <h1 className="text-xl font-semibold">This link has expired</h1>
        <p className="mt-2 text-sm text-neutral-600">Please ask the magazine team to send you a new link. / कृपया नई लिंक मांगें।</p>
      </Shell>
    );
  }
  const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, m.orgId) });
  if (!org) notFound();
  return (
    <Shell>
      <div className="text-xs font-semibold uppercase tracking-widest text-[#8b1e2d]">{org.shortName} · magazine directory</div>
      <h1 className="mt-1 text-2xl font-semibold">Check your details / अपनी जानकारी जांचें</h1>
      <p className="mt-1 text-sm text-neutral-600">
        Flat {m.unit ?? "—"}
        {m.sector ? `, ${m.sector}` : ""}. Your name, flat and mobile print in the telephone directory only if you say yes below. Emergency contacts stay with the association and are never printed.
      </p>
      {m.selfUpdatedAt && (
        <div className="mt-3 rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-900" role="status">
          ✓ Saved on {when.format(m.selfUpdatedAt)}. धन्यवाद! You can change it again until the link expires.
        </div>
      )}
      <div className="mt-5 border-t pt-5">
        <SelfUpdateForm
          token={token}
          initial={{
            name: m.name,
            nameHi: m.nameHi ?? "",
            household: m.household ?? "",
            phone: m.phone ?? "",
            email: m.email ?? "",
            emergencyName: m.emergencyName ?? "",
            emergencyPhone: m.emergencyPhone ?? "",
            showInDirectory: m.showInDirectory,
          }}
        />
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
