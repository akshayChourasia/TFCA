"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { deletePhoto, updatePhoto } from "@/app/(studio)/photo-actions";

export type PhotoView = {
  id: string;
  kind: "upload" | "submission";
  url: string;
  fileName: string;
  widthPx: number | null;
  heightPx: number | null;
  caption: string | null;
  credit: string | null;
  tags: string[];
  createdAt: string;
  entry: { id: string; number: number; title: string; author: string | null; consent: boolean } | null;
  usedOn: { issueId: string; label: string; pageId: string | null }[];
  sharpCm: number | null;
  low: boolean;
};

export function UploadPhotos() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className="text-sm">
      <label className="cursor-pointer rounded bg-[#1b365d] px-3 py-2 font-semibold text-white">
        {busy ?? "Upload photos"}
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          aria-label="Upload photos"
          onChange={async (e) => {
            const files = [...(e.target.files ?? [])];
            setError(null);
            for (const [i, f] of files.entries()) {
              setBusy(`Uploading ${i + 1} of ${files.length}…`);
              const fd = new FormData();
              fd.append("file", f);
              const res = await fetch("/api/uploads", { method: "POST", body: fd });
              if (!res.ok) setError(`${f.name}: ${((await res.json().catch(() => ({}))) as { error?: string }).error ?? "upload failed"}`);
            }
            setBusy(null);
            e.target.value = "";
            router.refresh();
          }}
        />
      </label>
      {error && <div className="mt-2 text-rose-700" role="alert">{error}</div>}
    </div>
  );
}

export function PhotoDetail({ photo }: { photo: PhotoView }) {
  const [caption, setCaption] = useState(photo.caption ?? "");
  const [credit, setCredit] = useState(photo.credit ?? "");
  const [tags, setTags] = useState(photo.tags.join(", "));
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const run = (fn: () => Promise<unknown>, ok: string) =>
    start(async () => {
      setMsg(null);
      try {
        await fn();
        setMsg({ ok: true, text: ok });
      } catch (e) {
        setMsg({ ok: false, text: (e as Error).message });
      }
    });
  return (
    <div className="space-y-3 card p-4 text-sm" aria-label="Photo details" role="region">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.url} alt={photo.caption ?? ""} className="max-h-72 w-full rounded bg-neutral-100 object-contain" />
      <div>
        <div className="font-medium break-all">{photo.fileName}</div>
        <div className="text-xs text-neutral-500">
          {photo.widthPx && photo.heightPx ? `${photo.widthPx} × ${photo.heightPx} px` : "Size unknown"}
          {photo.sharpCm !== null && ` · prints sharp up to ${photo.sharpCm} cm wide`}
        </div>
        {photo.low && <div className="mt-1 text-xs text-rose-700">Too small for a half-page photo. Use it small, or ask for the original.</div>}
      </div>
      {photo.entry && (
        <div className="rounded bg-violet-50 px-3 py-2 text-xs text-violet-900">
          From entry <Link href={`/editorial?id=${photo.entry.id}`} className="underline">#{String(photo.entry.number).padStart(3, "0")} {photo.entry.title}</Link>
          {photo.entry.author ? ` by ${photo.entry.author}` : ""}.{" "}
          {photo.entry.consent ? "Consent to print recorded." : <strong>No consent to print yet.</strong>}
        </div>
      )}
      <div>
        <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Used on</div>
        {photo.usedOn.length ? (
          <ul className="mt-1 space-y-0.5">
            {photo.usedOn.map((u, i) => (
              <li key={i}>
                {u.pageId ? <Link href={`/issues/${u.issueId}/pages/${u.pageId}`} className="text-[#006398] underline">{u.label}</Link> : u.label}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-neutral-500">Not used on any page yet.</p>
        )}
      </div>
      {photo.kind === "upload" ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => updatePhoto(photo.id, { caption, credit, tags }), "Saved");
          }}
        >
          <label className="block">
            Caption
            <input value={caption} onChange={(e) => setCaption(e.target.value)} className="mt-1 block w-full rounded border px-2 py-1.5" />
          </label>
          <label className="block">
            Photo credit
            <input value={credit} onChange={(e) => setCredit(e.target.value)} className="mt-1 block w-full rounded border px-2 py-1.5" />
          </label>
          <label className="block">
            Tags (comma separated)
            <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="holi, sports day, 2027" className="mt-1 block w-full rounded border px-2 py-1.5" />
          </label>
          <div className="flex items-center justify-between gap-2">
            <button disabled={pending} className="rounded bg-[#1b365d] px-3 py-1.5 font-semibold text-white disabled:opacity-50">Save</button>
            <a href={photo.url} download={photo.fileName} className="text-xs underline">Download original</a>
            <button
              type="button"
              disabled={pending}
              className="text-xs text-rose-700 underline"
              onClick={() => {
                if (confirm("Delete this photo for good?")) run(async () => (await deletePhoto(photo.id), router.replace("/photos")), "Deleted");
              }}
            >
              Delete
            </button>
          </div>
        </form>
      ) : (
        <a href={photo.url} download={photo.fileName} className="inline-block text-xs underline">Download original</a>
      )}
      {msg && <div className={msg.ok ? "text-emerald-800" : "text-rose-700"} role={msg.ok ? "status" : "alert"}>{msg.text}</div>}
    </div>
  );
}

type PickerPhoto = { id: string; url: string; label: string; widthPx: number | null };

/** "Choose from library" for image fields in the page editor. */
export function PhotoPicker({ onPick, onClose }: { onPick: (url: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [list, setList] = useState<PickerPhoto[] | null>(null);
  useEffect(() => {
    const t = setTimeout(async () => {
      const res = await fetch(`/api/photos?q=${encodeURIComponent(q)}`);
      if (res.ok) setList(((await res.json()) as { photos: PickerPhoto[] }).photos);
    }, 200);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-label="Photo library" onClick={onClose}>
      <div className="max-h-[80vh] w-full max-w-3xl overflow-auto rounded-lg bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search photos" aria-label="Search photos" className="flex-1 rounded border px-3 py-1.5 text-sm" />
          <button className="rounded bg-surface-high font-semibold text-ink hover:bg-surface-highest px-3 py-1.5 text-sm" onClick={onClose}>Close</button>
        </div>
        {list === null ? (
          <p className="mt-4 text-sm text-neutral-500">Loading…</p>
        ) : list.length === 0 ? (
          <p className="mt-4 text-sm text-neutral-500">No photos. Upload some in the Photo library.</p>
        ) : (
          <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2">
            {list.map((p) => (
              <li key={p.id}>
                <button className="block w-full overflow-hidden rounded border text-left hover:ring-2 hover:ring-[#1b365d]" onClick={() => onPick(p.url)} aria-label={`Use ${p.label}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt="" className="aspect-[4/3] w-full object-cover" />
                  <div className="truncate px-1.5 py-1 text-xs">{p.label}</div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
