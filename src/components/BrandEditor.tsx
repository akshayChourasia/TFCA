"use client";

import { useState, useTransition } from "react";
import { saveBrand, type BrandInput } from "@/app/(studio)/brand-actions";
import { FONT_PAIRS, PALETTES, contrast, printsDuller, type BrandKit } from "@/lib/brand";
import { PageThumb } from "@/components/PageThumb";
import type { PageInput } from "@/templates/MagazinePage";
import type { RenderContext } from "@/templates/types";

type Form = Omit<BrandInput, "masthead" | "logoUrl"> & { masthead: string[]; logoUrl: string };
const COLOR_LABELS: Record<keyof BrandKit["colors"], string> = {
  primary: "Main colour (titles, bars)",
  band: "Band colour (header and footer strips)",
  accent: "Accent (page numbers, quotes)",
  text: "Text colour",
};

export function BrandEditor({ initial, samples, ctx }: { initial: Form; samples: { page: PageInput; pageNumber: number }[]; ctx: Omit<RenderContext, "section" | "pageNumber"> | null }) {
  const [v, setV] = useState<Form>(initial);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const pair = FONT_PAIRS.find((f) => f.key === v.fonts) ?? FONT_PAIRS[0];
  const brand: BrandKit = { masthead: v.masthead, tagline: v.tagline, logoUrl: v.logoUrl || undefined, colors: v.colors, fonts: { body: pair.body, heading: pair.heading } };
  const warnings = [
    contrast(v.colors.text, "#ffffff") < 7 && "Text colour is light for body text. Use something near black.",
    contrast(v.colors.primary, "#ffffff") < 4.5 && "The main colour is too light for titles on white paper.",
    contrast(v.colors.text, v.colors.band) < 4.5 && "Text on the band colour is hard to read. Use a lighter band.",
    ...(Object.keys(v.colors) as (keyof BrandKit["colors"])[]).filter((k) => printsDuller(v.colors[k])).map((k) => `${COLOR_LABELS[k].split(" (")[0]} is very bright on screen and will print duller.`),
  ].filter(Boolean) as string[];
  const changed = JSON.stringify(v) !== JSON.stringify(initial);

  return (
    <div className="grid gap-6 xl:grid-cols-[480px_1fr]">
      <form
        className="space-y-5 rounded-lg border bg-white p-5 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setMsg(null);
            try {
              await saveBrand(v);
              setMsg({ ok: true, text: "Saved. Every page now uses the new look." });
            } catch (err) {
              const m = (err as Error).message;
              try {
                setMsg({ ok: false, text: (JSON.parse(m) as { message: string }[])[0]?.message ?? m });
              } catch {
                setMsg({ ok: false, text: m });
              }
            }
          });
        }}
      >
        <fieldset className="space-y-2">
          <legend className="font-semibold">Township</legend>
          <label className="block">
            Full name
            <input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className="mt-1 block w-full rounded border px-2 py-1.5" />
          </label>
          <label className="block">
            Short name (on invoices, file names)
            <input value={v.shortName} onChange={(e) => setV({ ...v, shortName: e.target.value })} className="mt-1 block w-32 rounded border px-2 py-1.5" />
          </label>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="font-semibold">Masthead</legend>
          {["Small top line", "Middle line", "Big title (Devanagari works best)"].map((label, i) => (
            <label key={i} className="block">
              {label}
              <input
                value={v.masthead[i]}
                onChange={(e) => setV({ ...v, masthead: v.masthead.map((m, j) => (j === i ? e.target.value : m)) })}
                className="mt-1 block w-full rounded border px-2 py-1.5"
              />
            </label>
          ))}
          <label className="block">
            Tagline
            <input value={v.tagline} onChange={(e) => setV({ ...v, tagline: e.target.value })} className="mt-1 block w-full rounded border px-2 py-1.5" />
          </label>
          <div className="flex items-center gap-3">
            {v.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={v.logoUrl} alt="Logo" className="h-12 w-12 rounded border object-contain" />
            )}
            <label className="cursor-pointer rounded border px-3 py-1.5">
              {uploading ? "Uploading…" : v.logoUrl ? "Change logo" : "Upload logo"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                aria-label="Logo file"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setUploading(true);
                  const fd = new FormData();
                  fd.append("file", f);
                  const res = await fetch("/api/uploads", { method: "POST", body: fd });
                  setUploading(false);
                  if (res.ok) setV({ ...v, logoUrl: ((await res.json()) as { url: string }).url });
                }}
              />
            </label>
            {v.logoUrl && (
              <button type="button" className="text-xs underline" onClick={() => setV({ ...v, logoUrl: "" })}>Remove</button>
            )}
          </div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="font-semibold">Colours</legend>
          <div className="flex flex-wrap gap-2">
            {PALETTES.map((p) => (
              <button key={p.name} type="button" onClick={() => setV({ ...v, colors: p.colors })} className="flex items-center gap-1.5 rounded border px-2 py-1 text-xs">
                <span className="flex">
                  {Object.values(p.colors).slice(0, 3).map((c) => (
                    <span key={c} className="h-3 w-3" style={{ background: c }} />
                  ))}
                </span>
                {p.name}
              </button>
            ))}
          </div>
          {(Object.keys(COLOR_LABELS) as (keyof BrandKit["colors"])[]).map((k) => (
            <label key={k} className="flex items-center gap-2">
              <input type="color" value={v.colors[k]} onChange={(e) => setV({ ...v, colors: { ...v.colors, [k]: e.target.value } })} aria-label={COLOR_LABELS[k]} className="h-8 w-10 rounded border" />
              <input
                value={v.colors[k]}
                onChange={(e) => setV({ ...v, colors: { ...v.colors, [k]: e.target.value } })}
                aria-label={`${COLOR_LABELS[k]} code`}
                className="w-24 rounded border px-2 py-1 font-mono text-xs"
              />
              <span>{COLOR_LABELS[k]}</span>
            </label>
          ))}
          {warnings.length > 0 && (
            <ul className="list-disc rounded bg-amber-50 py-2 pl-7 pr-3 text-xs text-amber-900" aria-label="Colour warnings">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </fieldset>
        <fieldset className="space-y-1">
          <legend className="font-semibold">Fonts</legend>
          {FONT_PAIRS.map((f) => (
            <label key={f.key} className="flex items-center gap-2">
              <input type="radio" name="fonts" checked={v.fonts === f.key} onChange={() => setV({ ...v, fonts: f.key })} />
              <span style={{ fontFamily: f.heading }}>{f.label}</span>
            </label>
          ))}
        </fieldset>
        <div className="flex items-center gap-3">
          <button disabled={pending || !changed} className="rounded bg-[#1d2b4f] px-4 py-2 font-semibold text-white disabled:opacity-50">
            {pending ? "Saving…" : "Save brand kit"}
          </button>
          {changed && (
            <button type="button" className="text-xs underline" onClick={() => setV(initial)}>Undo changes</button>
          )}
        </div>
        {msg && <div className={msg.ok ? "text-emerald-800" : "text-rose-700"} role={msg.ok ? "status" : "alert"}>{msg.text}</div>}
      </form>
      <section aria-label="Preview" className="min-w-0">
        <h2 className="mb-2 text-sm font-semibold text-neutral-600">Preview {changed && <span className="font-normal text-amber-700">(not saved yet)</span>}</h2>
        {ctx && samples.length ? (
          <div className="flex flex-wrap gap-4">
            {samples.map((s) => (
              <PageThumb key={s.pageNumber} widthPx={320} page={s.page} ctx={{ ...ctx, brand, pageNumber: s.pageNumber }} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-neutral-500">Create an issue to see a preview.</p>
        )}
      </section>
    </div>
  );
}
