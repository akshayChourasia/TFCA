/** Saddle-stitch maths and filler presets for the flatplan. Pure functions only. */

export type FlatPage = { id: string; pageNumber: number; status: string; section: string | null };

/**
 * Printer pairs for a saddle-stitched book of n pages (n a multiple of 4).
 * Sheet s carries, on its outer side, pages (2s-1, n-2s+2) and, on its inner
 * side, pages (2s, n-2s+1). Every pair's page numbers add up to n + 1.
 */
export function saddleSheets(n: number) {
  const total = Math.ceil(n / 4) * 4;
  const sheets: { sheet: number; sides: { left: number; right: number }[] }[] = [];
  for (let s = 1; s <= total / 4; s++) {
    sheets.push({
      sheet: s,
      sides: [
        { left: total - 2 * s + 2, right: 2 * s - 1 },
        { left: 2 * s, right: total - 2 * s + 1 },
      ],
    });
  }
  return { total, sheets };
}

const READY = new Set(["approved", "locked"]);
export const isReady = (status: string) => READY.has(status);

export function flatplanStats(pages: FlatPage[]) {
  const n = pages.length;
  const count = (f: (p: FlatPage) => boolean) => pages.filter(f).length;
  const approved = count((p) => isReady(p.status));
  return {
    total: n,
    multipleOf4: n % 4 === 0,
    toAdd: n % 4 === 0 ? 0 : 4 - (n % 4),
    sheets: Math.ceil(n / 4),
    approved,
    approvedPct: n ? Math.round((approved / n) * 100) : 0,
    inProgress: count((p) => p.status === "draft" || p.status === "proofreading"),
    needsFiller: count((p) => p.status === "empty"),
  };
}

/** Runs of consecutive pages that share a section name. */
export function sectionRuns(pages: FlatPage[]) {
  const runs: { name: string; pages: FlatPage[] }[] = [];
  for (const p of pages) {
    const name = p.section?.trim() || "No section";
    const last = runs[runs.length - 1];
    if (last && last.name === name) last.pages.push(p);
    else runs.push({ name, pages: [p] });
  }
  return runs;
}

const PALETTE = ["#1f5fa8", "#8b1e2d", "#0f766e", "#b45309", "#6d28d9", "#be185d", "#4d7c0f", "#0e7490"];
export function sectionColor(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return name === "No section" ? "#9ca3af" : PALETTE[h % PALETTE.length];
}

/** Ready-made pages for filling gaps: one click turns an empty page into one of these. */
export const FILLERS: { key: string; name: string; description: string; templateKey: string; section: string; data: Record<string, unknown> }[] = [
  {
    key: "helpline",
    name: "Township helpline numbers",
    description: "Clubhouse, security, maintenance, electricity, ambulance and fire, on one page.",
    templateKey: "article",
    section: "Township",
    data: {
      title: "आपातकालीन एवं हेल्पलाइन नंबर",
      columns: "1",
      body: "- क्लबहाउस: \n- सुरक्षा कक्ष: \n- मेंटेनेंस ऑफिस: \n- बिजली (MPEB): 1912\n- एम्बुलेंस: 108\n- फायर ब्रिगेड: 101\n- पुलिस: 112",
    },
  },
  {
    key: "kids",
    name: "Kids corner drawings",
    description: "A grid for children's drawings with their names.",
    templateKey: "collage",
    section: "Kids Corner",
    data: { title: "बाल प्रतिभा · Kids Corner", photos: [] },
  },
  {
    key: "memories",
    name: "Year in photos",
    description: "Photo collage of the year's events.",
    templateKey: "collage",
    section: "Memories",
    data: { title: "यादें · Memories", photos: [] },
  },
  {
    key: "ad",
    name: "Full-page ad",
    description: "An ad page with one full slot, for an unsold or late booking.",
    templateKey: "ads",
    section: "Advertisements",
    data: { layout: "full", slots: [] },
  },
];
