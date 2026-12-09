/** Content slots for custom layout templates. Safe to import in client components. */
import type { Box, SlotKey } from "@/templates/types";
import { CONTENT } from "@/templates/geometry";

export const SLOT_LABELS: Record<SlotKey, string> = {
  section: "Section name",
  title: "Headline",
  subtitle: "Subheading",
  author: "Byline",
  body: "Body text",
  quote: "Pull quote",
  photo: "Photo",
};

/** What can go into a template's slots. */
export type SlotContent = Partial<Record<Exclude<SlotKey, "photo">, string>> & { photo?: string };

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** The content already on a page, read from its template fields. */
export function contentFromPage(templateKey: string, data: Record<string, unknown>, section: string | null): SlotContent {
  const photos = Array.isArray(data.photos) ? (data.photos as { src?: string }[]) : [];
  return {
    section: section ?? undefined,
    title: str(data.title) || undefined,
    subtitle: str(data.subtitle) || str(data.personRole) || undefined,
    author: str(data.author) || str(data.personName) || undefined,
    body: str(data.body) || undefined,
    quote: str(data.quote) || undefined,
    photo: str(data.image) || str(data.photo) || photos[0]?.src || undefined,
  };
}

/** Puts content into slot boxes. Slots with no content keep the template's placeholder. */
export function fillSlots(boxes: Box[], content: SlotContent): Box[] {
  return boxes.map((b) => {
    if (!b.slot) return b;
    if (b.slot === "photo") return content.photo ? { ...b, src: content.photo } : b;
    const v = content[b.slot];
    return v ? { ...b, text: v } : b;
  });
}

const PT_MM = 25.4 / 72;

/**
 * About how many words fit in a text box: average glyph width of half an em,
 * 1.6 line height, six characters a word. Devanagari runs close to this in
 * the house serif. A guide, not a promise.
 */
export function capacityWords(box: Box) {
  if (box.kind !== "text") return 0;
  const size = (box.fontSize ?? 11) * PT_MM;
  const cols = Math.max(1, box.columns ?? 1);
  const colW = (box.w - 6 * (cols - 1)) / cols;
  const perLine = Math.max(0, colW / (size * 0.5));
  const lines = Math.max(0, Math.floor(box.h / (size * 1.6)));
  return Math.round((perLine * lines * cols) / 6);
}

/** Dots per inch a photo would print at in a box of this width. */
export const printDpi = (widthPx: number, boxWmm: number) => Math.round(widthPx / (boxWmm / 25.4));

const L = CONTENT.inner;
const W = 210 - CONTENT.inner - CONTENT.outer;
let seq = 0;
const id = () => `s${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Pieces for the builder's palette. Each makes a fresh box at a sensible place. */
export const PALETTE: { key: string; label: string; help: string; make: () => Box }[] = [
  {
    key: "band",
    label: "Header band",
    help: "Coloured strip with the section name",
    make: () => ({ id: id(), kind: "shape", x: L, y: CONTENT.top, w: W, h: 16, fill: "#1d2b4f", radius: 2 }),
  },
  {
    key: "section",
    label: "Section name slot",
    help: "Filled from the page's section",
    make: () => ({ id: id(), kind: "text", slot: "section", x: L + 5, y: CONTENT.top + 4, w: W - 10, h: 9, text: "SECTION", fontSize: 11, font: "heading", bold: true, color: "#ffffff" }),
  },
  {
    key: "title",
    label: "Headline slot",
    help: "Heading font, large",
    make: () => ({ id: id(), kind: "text", slot: "title", x: L, y: CONTENT.top + 22, w: W, h: 24, text: "शीर्षक यहाँ आएगा", fontSize: 24, font: "heading", bold: true, color: "#8b1e2d" }),
  },
  {
    key: "subtitle",
    label: "Subheading slot",
    help: "One or two lines under the headline",
    make: () => ({ id: id(), kind: "text", slot: "subtitle", x: L, y: CONTENT.top + 47, w: W, h: 10, text: "Subheading", fontSize: 12, color: "#444444" }),
  },
  {
    key: "photo",
    label: "Photo slot",
    help: "Filled from the entry's first photo",
    make: () => ({ id: id(), kind: "image", slot: "photo", x: L, y: CONTENT.top + 60, w: 100, h: 70, radius: 2 }),
  },
  {
    key: "quote",
    label: "Pull quote slot",
    help: "A short line in large type",
    make: () => ({ id: id(), kind: "text", slot: "quote", x: L + 106, y: CONTENT.top + 62, w: W - 106, h: 60, text: "“एक पंक्ति जो पाठक को रोक ले।”", fontSize: 16, font: "heading", bold: true, color: "#c2571a" }),
  },
  {
    key: "body2",
    label: "Body text, 2 columns",
    help: "Long text that flows over two columns",
    make: () => ({ id: id(), kind: "text", slot: "body", columns: 2, x: L, y: CONTENT.top + 135, w: W, h: 105, text: "लेख का मुख्य भाग यहाँ आएगा।", fontSize: 10.5, color: "#1d1d1f" }),
  },
  {
    key: "body1",
    label: "Body text, 1 column",
    help: "For short pieces or beside a photo",
    make: () => ({ id: id(), kind: "text", slot: "body", x: L, y: CONTENT.top + 135, w: W, h: 105, text: "लेख का मुख्य भाग यहाँ आएगा।", fontSize: 11, color: "#1d1d1f" }),
  },
  {
    key: "author",
    label: "Byline slot",
    help: "Resident's name and flat",
    make: () => ({ id: id(), kind: "text", slot: "author", x: L, y: 297 - CONTENT.bottom - 8, w: W, h: 7, text: "— नाम, फ्लैट", fontSize: 10, bold: true, align: "right", color: "#1d2b4f" }),
  },
  {
    key: "text",
    label: "Fixed text",
    help: "Text that is the same on every page",
    make: () => ({ id: id(), kind: "text", x: L, y: CONTENT.top + 60, w: 80, h: 12, text: "टेक्स्ट", fontSize: 12, color: "#1d1d1f" }),
  },
  {
    key: "shape",
    label: "Colour block",
    help: "Background panel or rule",
    make: () => ({ id: id(), kind: "shape", x: L, y: CONTENT.top + 58, w: W, h: 1, fill: "#c2571a" }),
  },
];

const piece = (key: string) => PALETTE.find((p) => p.key === key)!.make();

/**
 * A starting layout under the standard frame (which already prints the
 * section band): headline, subheading, photo with pull quote, two-column
 * body and byline.
 */
export function starterLayout(): Box[] {
  const top = CONTENT.top + 4;
  const at: Record<string, Partial<Box>> = {
    title: { y: top, h: 22 },
    subtitle: { y: top + 23, h: 9 },
    photo: { y: top + 35, h: 68 },
    quote: { y: top + 37, h: 60 },
    body2: { y: top + 108, h: 297 - CONTENT.bottom - 12 - (top + 108) },
    author: {},
  };
  return Object.entries(at).map(([k, pos], i) => ({ ...piece(k), ...pos, z: i + 1 }));
}
