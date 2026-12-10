import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { LOW_RES_PX, loadPhotos, sharpCm } from "@/lib/photos";
import { PhotoDetail, UploadPhotos } from "@/components/PhotoTools";
import { Icon } from "@/components/Shell";

export const dynamic = "force-dynamic";

const FILTERS = [
  { key: "", label: "All" },
  { key: "team", label: "Team uploads" },
  { key: "residents", label: "From residents" },
  { key: "unused", label: "Not used yet" },
  { key: "low", label: "Too small to print" },
] as const;

export default async function PhotosPage({ searchParams }: PageProps<"/photos">) {
  const user = await requireUser();
  if (!can(user.role, "pages.edit")) return <div className="p-4 md:p-8 text-neutral-600">Your role can&apos;t see the photo library.</div>;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const filter = FILTERS.some((f) => f.key === sp.show) ? (sp.show as string) : "";
  const all = await loadPhotos(user.org.id);
  const shown = all.filter(
    (p) =>
      (filter !== "team" || p.kind === "upload") &&
      (filter !== "residents" || p.kind === "submission") &&
      (filter !== "unused" || p.usedOn.length === 0) &&
      (filter !== "low" || (p.widthPx !== null && p.widthPx < LOW_RES_PX)) &&
      (!q || [p.fileName, p.caption, p.credit, p.entry?.title, p.entry?.author, ...p.tags].some((x) => x?.toLowerCase().includes(q))),
  );
  const selected = all.find((p) => p.id === sp.id) ?? null;
  const href = (patch: Record<string, string>) => {
    const s = new URLSearchParams({ ...(q ? { q } : {}), ...(filter ? { show: filter } : {}), ...(selected ? { id: selected.id } : {}), ...patch });
    for (const [k, v] of [...s.entries()]) if (!v) s.delete(k);
    return `/photos${s.size ? `?${s}` : ""}`;
  };
  const counts = {
    unused: all.filter((p) => !p.usedOn.length).length,
    low: all.filter((p) => p.widthPx !== null && p.widthPx < LOW_RES_PX).length,
  };

  return (
    <div className="space-y-5 p-4 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl bg-gradient-to-br from-surface-low to-surface-mid p-5 md:p-6 shadow-[0px_1px_8px_0px_rgba(0,0,0,0.04)]">
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.66px] text-secondary"><Icon name="photo_library" className="text-[14px]" />Photo library</div>
<h1 className="font-serif text-2xl md:text-3xl font-bold tracking-[-0.5px] text-primary">Photo library</h1>
          <p className="mt-1 text-sm text-neutral-600">
            {all.length} photos from the team and residents. {counts.unused} not used yet, {counts.low} too small to print sharp.
          </p>
        </div>
        <UploadPhotos />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <nav className="flex flex-wrap gap-1" aria-label="Photo filters">
          {FILTERS.map((f) => (
            <Link key={f.key} href={href({ show: f.key, id: "" })} className={`rounded-full border px-3 py-1 ${filter === f.key ? "border-[#1b365d] bg-[#1b365d] text-white" : "bg-white"}`}>
              {f.label}
            </Link>
          ))}
        </nav>
        <form action="/photos" className="flex gap-2">
          {filter && <input type="hidden" name="show" value={filter} />}
          <input name="q" defaultValue={q} placeholder="Search caption, tag, name" aria-label="Search photos" className="w-56 rounded border px-3 py-1" />
          <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1">Search</button>
        </form>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] content-start gap-3" aria-label="Photos">
          {shown.map((p) => {
            const low = p.widthPx !== null && p.widthPx < LOW_RES_PX;
            return (
              <li key={p.id} aria-label={p.caption || p.fileName}>
                <Link
                  href={href({ id: p.id })}
                  scroll={false}
                  className={`block overflow-hidden card ${selected?.id === p.id ? "ring-2 ring-[#1b365d]" : ""}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={p.caption ?? ""} loading="lazy" className="aspect-[4/3] w-full bg-neutral-100 object-cover" />
                  <div className="space-y-0.5 p-2 text-xs">
                    <div className="truncate font-medium">{p.caption || p.fileName}</div>
                    <div className="flex flex-wrap gap-1">
                      {p.kind === "submission" && <span className="rounded bg-violet-100 px-1 text-violet-900">Resident</span>}
                      {p.usedOn.length ? <span className="rounded bg-emerald-100 px-1 text-emerald-900">Used ×{p.usedOn.length}</span> : <span className="rounded bg-neutral-100 px-1">Unused</span>}
                      {low && <span className="rounded bg-rose-100 px-1 text-rose-800">Small</span>}
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
          {!shown.length && <li className="col-span-full card p-6 text-center text-sm text-neutral-500">No photos match.</li>}
        </ul>
        <aside>
          {selected ? (
            <PhotoDetail
              key={selected.id}
              photo={{
                ...selected,
                createdAt: selected.createdAt.toISOString(),
                sharpCm: sharpCm(selected.widthPx),
                low: selected.widthPx !== null && selected.widthPx < LOW_RES_PX,
              }}
            />
          ) : (
            <div className="card p-4 text-sm text-neutral-500">Pick a photo to see where it&apos;s used, how big it prints, and to add a caption or credit.</div>
          )}
        </aside>
      </div>
    </div>
  );
}
