"use client";

import { useMemo, useState, useTransition } from "react";
import { applyTemplate, updateTemplate } from "@/app/(studio)/template-actions";
import { BoxInspector, FreeCanvas } from "@/components/FreeEditor";
import { PALETTE, SLOT_LABELS, capacityWords, fillSlots, printDpi, type SlotContent } from "@/lib/slots";
import { wordCount } from "@/lib/submissions";
import { A4, CONTENT } from "@/templates/geometry";
import { SLOT_KEYS, type Box, type RenderContext, type SlotKey } from "@/templates/types";

export type BuilderTemplate = {
  id: string;
  name: string;
  description: string;
  section: string;
  kind: "preset" | "layout";
  baseKey: string;
  data: Record<string, unknown>;
  boxes: Box[];
  freeBase: "template" | "blank";
};
export type SimEntry = { id: string; label: string; content: SlotContent; photoWidthPx: number | null };
export type ApplyPage = { id: string; label: string; fromThis: boolean; locked: boolean };

export function TemplateBuilder(props: {
  template: BuilderTemplate;
  ctx: Omit<RenderContext, "section">;
  baseOptions: { key: string; name: string }[];
  entries: SimEntry[];
  pages: ApplyPage[];
  issueTitle: string | null;
  canApply: boolean;
}) {
  const t = props.template;
  const [name, setName] = useState(t.name);
  const [description, setDescription] = useState(t.description);
  const [section, setSection] = useState(t.section);
  const [baseKey, setBaseKey] = useState(t.baseKey);
  const [freeBase, setFreeBase] = useState(t.freeBase);
  const [boxes, setBoxes] = useState<Box[]>(t.boxes);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [mode, setMode] = useState<"slots" | "simulate">("slots");
  const [simId, setSimId] = useState(props.entries[0]?.id ?? "");
  const [chosen, setChosen] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const layout = t.kind === "layout";

  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setDirty(true);
    setMsg(null);
  };
  const changeBoxes = edit(setBoxes);
  const selected = boxes.find((b) => b.id === selectedId) ?? null;
  const sim = props.entries.find((e) => e.id === simId);
  const shownBoxes = useMemo(
    () => (mode === "simulate" && sim ? fillSlots(boxes, { ...sim.content, section: section || sim.content.section }) : boxes),
    [mode, sim, boxes, section],
  );

  const bodyBoxes = boxes.filter((b) => b.slot === "body");
  const capacity = bodyBoxes.reduce((n, b) => n + capacityWords(b), 0);
  const simWords = sim?.content.body ? wordCount(sim.content.body) : 0;
  const photoBox = boxes.find((b) => b.slot === "photo");
  const simDpi = sim?.photoWidthPx && photoBox ? printDpi(sim.photoWidthPx, photoBox.w) : null;
  const missingSlots = SLOT_KEYS.filter((k) => ["title", "body"].includes(k) && !boxes.some((b) => b.slot === k));

  const save = () =>
    start(async () => {
      try {
        await updateTemplate(t.id, { name, description, section, boxes, freeBase, baseKey });
        setDirty(false);
        setMsg({ ok: true, text: "Template saved" });
      } catch (e) {
        setMsg({ ok: false, text: (e as Error).message });
      }
    });
  const apply = () =>
    start(async () => {
      try {
        if (dirty) await updateTemplate(t.id, { name, description, section, boxes, freeBase, baseKey });
        setDirty(false);
        const n = await applyTemplate(t.id, chosen);
        setChosen([]);
        setMsg({ ok: true, text: `Applied to ${n} page${n === 1 ? "" : "s"}. Their text and photos moved into the slots.` });
      } catch (e) {
        setMsg({ ok: false, text: (e as Error).message });
      }
    });

  const input = "mt-1 block w-full rounded border px-2 py-1.5";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <input
            aria-label="Template name"
            value={name}
            onChange={(e) => edit(setName)(e.target.value)}
            className="w-full rounded border-transparent px-1 font-serif text-2xl font-bold hover:border-neutral-200 focus:border-neutral-300"
          />
          <div className="mt-1 flex flex-wrap gap-2 px-1 text-xs">
            <span className="rounded bg-sky-100 px-1.5 py-0.5 text-sky-800">{layout ? "Layout with content slots" : "Preset of a built-in template"}</span>
            {section && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">{section}</span>}
          </div>
        </div>
        <div className="flex items-center gap-2 text-sm">
          {layout && (
            <div className="flex rounded-lg border bg-white p-1" role="group" aria-label="Canvas mode">
              <button className={`rounded px-3 py-1 ${mode === "slots" ? "bg-[#1d2b4f] font-semibold text-white" : ""}`} onClick={() => setMode("slots")} aria-pressed={mode === "slots"}>
                Design slots
              </button>
              <button
                className={`rounded px-3 py-1 ${mode === "simulate" ? "bg-[#1d2b4f] font-semibold text-white" : ""}`}
                onClick={() => {
                  setMode("simulate");
                  setSelectedId(null);
                }}
                aria-pressed={mode === "simulate"}
                disabled={!props.entries.length}
                title={props.entries.length ? undefined : "No submissions to try it with yet"}
              >
                Try with real content
              </button>
            </div>
          )}
          {dirty && <span className="text-xs text-amber-700">Unsaved changes</span>}
          <button className="rounded bg-[#1d2b4f] px-4 py-2 font-semibold text-white disabled:opacity-50" disabled={pending || !dirty} onClick={save}>
            Save template
          </button>
        </div>
      </div>
      {msg && <div className={`rounded px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`} role="status">{msg.text}</div>}

      <div className="grid items-start gap-4 xl:grid-cols-[250px_minmax(0,1fr)_320px]">
        {/* Left: details, palette, guides */}
        <div className="space-y-4 text-sm">
          <section className="rounded-lg border bg-white p-4">
            <label className="block">
              Section
              <input value={section} onChange={(e) => edit(setSection)(e.target.value)} placeholder="Our people" className={input} />
            </label>
            <label className="mt-2 block">
              Description
              <textarea value={description} onChange={(e) => edit(setDescription)(e.target.value)} rows={2} className={input} />
            </label>
            <label className="mt-2 block">
              Page frame from
              <select value={baseKey} onChange={(e) => edit(setBaseKey)(e.target.value)} className={input} disabled={!layout}>
                {props.baseOptions.map((o) => (
                  <option key={o.key} value={o.key}>{o.name}</option>
                ))}
              </select>
            </label>
            {layout && (
              <label className="mt-2 flex gap-2">
                <input type="checkbox" checked={freeBase === "template"} onChange={(e) => edit(setFreeBase)(e.target.checked ? "template" : "blank")} />
                Draw over that template&apos;s design
              </label>
            )}
          </section>
          {layout ? (
            <section className="rounded-lg border bg-white p-4" aria-label="Slots and pieces">
              <h2 className="font-semibold">Slots and pieces</h2>
              <p className="text-xs text-neutral-500">Click to add. Slots are filled from each page&apos;s content.</p>
              <ul className="mt-2 space-y-1.5">
                {PALETTE.map((p) => (
                  <li key={p.key}>
                    <button
                      className="w-full rounded border px-2 py-1.5 text-left hover:border-[#1d2b4f] disabled:opacity-50"
                      disabled={mode === "simulate"}
                      onClick={() => {
                        const z = boxes.reduce((m, b) => Math.max(m, b.z ?? 0), 0) + 1;
                        const b = { ...p.make(), z };
                        changeBoxes([...boxes, b]);
                        setSelectedId(b.id);
                      }}
                    >
                      <span className="font-medium">{p.label}</span>
                      <span className="block text-xs text-neutral-500">{p.help}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <section className="rounded-lg border bg-white p-4 text-neutral-600">
              This preset keeps the built-in design with its fields filled in. To change the fields, edit any page made from it and save it as a template again.
            </section>
          )}
          <section className="rounded-lg border bg-neutral-50 p-4 text-xs">
            <h2 className="text-sm font-semibold">Binding and safe guides</h2>
            <dl className="mt-2 grid grid-cols-2 gap-y-1">
              <dt>Trim</dt>
              <dd className="text-right">{A4.trimW} × {A4.trimH} mm</dd>
              <dt>Bleed</dt>
              <dd className="text-right">{A4.bleed} mm</dd>
              <dt>Inner margin (spine)</dt>
              <dd className="text-right">{CONTENT.inner} mm</dd>
              <dt>Outer margin</dt>
              <dd className="text-right">{CONTENT.outer} mm</dd>
              <dt>Top / bottom</dt>
              <dd className="text-right">{CONTENT.top} / {CONTENT.bottom} mm</dd>
            </dl>
            <p className="mt-2 text-neutral-500">Keep text inside the dashed line. Saddle stitching hides a little of the inner edge.</p>
          </section>
        </div>

        {/* Centre: canvas */}
        <div className="min-w-0 space-y-3">
          {layout && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-white px-4 py-2 text-sm" aria-label="Fit capacity">
              <span className="font-semibold">Fit capacity</span>
              <span>{bodyBoxes.length ? `about ${capacity} words of body text` : "Add a body text slot to see how much fits"}</span>
              {mode === "simulate" && sim && bodyBoxes.length > 0 && (
                <span className={`rounded px-2 py-0.5 text-xs ${simWords > capacity ? "bg-rose-100 text-rose-800" : "bg-emerald-100 text-emerald-800"}`}>
                  {simWords > capacity ? `${simWords} words: about ${simWords - capacity} too many` : `${simWords} words: fits (${Math.round((simWords / Math.max(capacity, 1)) * 100)}%)`}
                </span>
              )}
              {missingSlots.length > 0 && <span className="text-xs text-amber-700">No {missingSlots.map((k) => SLOT_LABELS[k as SlotKey].toLowerCase()).join(" or ")} slot yet</span>}
            </div>
          )}
          <FreeCanvas
            page={{ templateKey: baseKey, section: section || null, mode: layout ? "free" : "template", data: layout ? { __freeBase: freeBase } : t.data, boxes: shownBoxes }}
            ctx={props.ctx}
            boxes={shownBoxes}
            onChange={changeBoxes}
            selectedId={mode === "slots" ? selectedId : null}
            onSelect={setSelectedId}
            disabled={!layout || mode === "simulate"}
          />
        </div>

        {/* Right: inspector, simulation, apply */}
        <div className="space-y-4 text-sm">
          {layout && mode === "slots" && (
            <section className="rounded-lg border bg-white p-4" aria-label="Selected box">
              {selected ? (
                <>
                  <BoxInspector
                    box={selected}
                    onChange={(b) => changeBoxes(boxes.map((x) => (x.id === b.id ? b : x)))}
                    onDelete={() => {
                      changeBoxes(boxes.filter((x) => x.id !== selected.id));
                      setSelectedId(null);
                    }}
                    onLayer={(dir) => changeBoxes(boxes.map((x) => (x.id === selected.id ? { ...x, z: (x.z ?? 0) + dir } : x)))}
                  />
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-3">
                    <label>
                      Content slot
                      <select
                        className={input}
                        value={selected.slot ?? ""}
                        onChange={(e) => changeBoxes(boxes.map((x) => (x.id === selected.id ? { ...x, slot: (e.target.value || undefined) as SlotKey | undefined } : x)))}
                      >
                        <option value="">Fixed (same on every page)</option>
                        {SLOT_KEYS.filter((k) => (selected.kind === "image" ? k === "photo" : selected.kind === "text" && k !== "photo")).map((k) => (
                          <option key={k} value={k}>{SLOT_LABELS[k]}</option>
                        ))}
                      </select>
                    </label>
                    {selected.kind === "text" && (
                      <label>
                        Columns
                        <select className={input} value={selected.columns ?? 1} onChange={(e) => changeBoxes(boxes.map((x) => (x.id === selected.id ? { ...x, columns: Number(e.target.value) } : x)))}>
                          <option value={1}>1</option>
                          <option value={2}>2</option>
                          <option value={3}>3</option>
                        </select>
                      </label>
                    )}
                  </div>
                  {selected.slot === "body" && <p className="mt-2 text-xs text-neutral-500">This box holds about {capacityWords(selected)} words.</p>}
                </>
              ) : (
                <p className="text-neutral-500">Click a box on the page to change it, or add one from the left.</p>
              )}
            </section>
          )}

          {layout && (
            <section className="rounded-lg border bg-white p-4" aria-label="Try with real content">
              <h2 className="font-semibold">Try with real content</h2>
              <p className="text-xs text-neutral-500">Fill the slots with a submission to check it fits before using the template.</p>
              <select className={input} value={simId} onChange={(e) => { setSimId(e.target.value); setMode("simulate"); }} disabled={!props.entries.length} aria-label="Submission to try">
                {props.entries.map((e) => (
                  <option key={e.id} value={e.id}>{e.label}</option>
                ))}
                {!props.entries.length && <option>No submissions yet</option>}
              </select>
              {sim && (
                <dl className="mt-3 grid grid-cols-2 gap-y-1 text-xs">
                  <dt>Text</dt>
                  <dd className={`text-right ${simWords > capacity ? "text-rose-700" : "text-emerald-700"}`}>
                    {bodyBoxes.length ? (simWords > capacity ? "Too long" : "Fits") : "No body slot"} ({simWords} words)
                  </dd>
                  <dt>Photo</dt>
                  <dd className={`text-right ${simDpi !== null && simDpi < 300 ? "text-rose-700" : "text-emerald-700"}`}>
                    {!photoBox ? "No photo slot" : simDpi === null ? "No photo in this entry" : `${simDpi} dpi ${simDpi >= 300 ? "(good)" : "(below 300)"}`}
                  </dd>
                </dl>
              )}
            </section>
          )}

          <section className="rounded-lg border bg-white p-4" aria-label="Apply to pages">
            <h2 className="font-semibold">Apply to pages</h2>
            {!props.canApply ? (
              <p className="text-xs text-neutral-500">The current issue is read only, or there is no issue yet.</p>
            ) : (
              <>
                <p className="text-xs text-neutral-500">
                  Lay out pages of {props.issueTitle} with this template. Each page keeps its text and photos{layout ? ", moved into the slots" : ""}.
                </p>
                <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto">
                  {props.pages.map((p) => (
                    <li key={p.id}>
                      <label className={`flex items-start gap-2 rounded px-1 py-1 ${p.locked ? "text-neutral-400" : "hover:bg-neutral-50"}`}>
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          disabled={p.locked}
                          checked={chosen.includes(p.id)}
                          onChange={(e) => setChosen(e.target.checked ? [...chosen, p.id] : chosen.filter((x) => x !== p.id))}
                        />
                        <span>
                          {p.label}
                          {p.fromThis && <span className="ml-1 rounded bg-sky-100 px-1 text-[11px] text-sky-800">uses this</span>}
                          {p.locked && <span className="ml-1 text-[11px]">locked</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
                <button className="mt-3 w-full rounded bg-[#1d2b4f] px-3 py-2 font-semibold text-white disabled:opacity-50" disabled={pending || chosen.length === 0} onClick={apply}>
                  {chosen.length ? `Apply to ${chosen.length} page${chosen.length === 1 ? "" : "s"}` : "Choose pages to apply to"}
                </button>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
