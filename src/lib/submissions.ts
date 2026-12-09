/** Labels and helpers for resident submissions. Safe to import in client components. */

export const CATEGORIES = {
  memory: "Story / memory",
  article: "Article / poem",
  kids: "Kids corner (drawing)",
  photo: "Photo",
  milestone: "Achievement / milestone",
} as const;
export type Category = keyof typeof CATEGORIES;

export const LANGUAGES = { hi: "Hindi", en: "English", both: "Hindi + English" } as const;
export const SOURCES = { form: "Web form", whatsapp: "WhatsApp", paper: "Paper", email: "Email", docx: "Word file" } as const;

export const SUBMISSION_STATUSES = {
  received: "Received",
  shortlisted: "Shortlisted",
  editing: "Editing",
  proofreading: "Proofreading",
  approved: "Approved",
  placed: "On a page",
  rejected: "Set aside",
} as const;
export type SubmissionStatus = keyof typeof SUBMISSION_STATUSES;

export const PRINT_DPI = 300;

/** Largest size an image prints at 300 dpi, in centimetres. */
export function printSizeCm(widthPx: number, heightPx: number) {
  const cm = (px: number) => Math.round((px / PRINT_DPI) * 2.54 * 10) / 10;
  return { w: cm(widthPx), h: cm(heightPx) };
}

/**
 * How well a photo can print: full width of the A4 text area (18 cm),
 * half width (9 cm), or only small. Based on 300 dpi.
 */
export function photoQuality(widthPx: number | null) {
  if (!widthPx) return { level: "unknown" as const, label: "Size unknown" };
  const { w } = printSizeCm(widthPx, 0);
  if (w >= 18) return { level: "good" as const, label: "Prints full width" };
  if (w >= 9) return { level: "ok" as const, label: "Prints half width" };
  return { level: "low" as const, label: "Low resolution" };
}

export const formatNumber = (n: number) => `#${String(n).padStart(3, "0")}`;

export const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
