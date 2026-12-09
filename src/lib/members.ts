/** Members directory helpers. Safe to import in client components. */

/** Rows on one printed directory page (matches the directory template default). */
export const DIRECTORY_PER_PAGE = 60;
export const directoryPagesNeeded = (n: number) => Math.max(1, Math.ceil(n / DIRECTORY_PER_PAGE));

/** Parses CSV text (quoted fields, commas, new lines inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

export type ImportRow = {
  name: string;
  nameHi?: string;
  unit?: string;
  sector?: string;
  phone?: string;
  household?: string;
  email?: string;
  consent?: boolean;
};

/** Column names we recognise, in English and Hindi. */
const HEADERS: Record<keyof ImportRow, string[]> = {
  name: ["name", "head of household", "resident", "नाम"],
  nameHi: ["name_hi", "hindi name", "name (hindi)", "हिंदी नाम"],
  unit: ["unit", "flat", "flat no", "house", "फ्लैट"],
  sector: ["sector", "block", "tower", "सेक्टर"],
  phone: ["phone", "mobile", "mobile no", "contact", "मोबाइल"],
  household: ["household", "family", "members", "परिवार"],
  email: ["email", "e-mail"],
  consent: ["consent", "print", "show in directory", "directory", "सहमति"],
};

const yes = (v: string) => /^(y|yes|true|1|haan|हाँ|हां|ok)$/i.test(v.trim());

/** Maps CSV rows to members using the header row. Returns rows plus any problems found. */
export function rowsFromCsv(text: string): { rows: ImportRow[]; problems: string[]; columns: string[] } {
  const all = parseCsv(text);
  if (all.length < 2) return { rows: [], problems: ["Add a header row and at least one member."], columns: [] };
  const head = all[0].map((h) => h.trim().toLowerCase());
  const col = Object.fromEntries(
    (Object.keys(HEADERS) as (keyof ImportRow)[]).map((k) => [k, head.findIndex((h) => HEADERS[k].includes(h))]),
  ) as Record<keyof ImportRow, number>;
  if (col.name < 0) return { rows: [], problems: ["No “name” column found."], columns: [] };
  const problems: string[] = [];
  const rows: ImportRow[] = [];
  all.slice(1).forEach((r, i) => {
    const get = (k: keyof ImportRow) => (col[k] >= 0 ? (r[col[k]] ?? "").trim() : "");
    const name = get("name");
    if (!name) return problems.push(`Row ${i + 2}: no name, skipped.`);
    const phone = get("phone").replace(/[^\d+]/g, "");
    if (phone && phone.replace(/\D/g, "").length < 10) problems.push(`Row ${i + 2}: ${name}'s phone looks short.`);
    rows.push({
      name: name.slice(0, 120),
      nameHi: get("nameHi") || undefined,
      unit: get("unit") || undefined,
      sector: get("sector") || undefined,
      phone: phone || undefined,
      household: get("household") || undefined,
      email: get("email") || undefined,
      consent: col.consent >= 0 ? yes(get("consent")) : undefined,
    });
  });
  return { rows, problems, columns: (Object.keys(col) as (keyof ImportRow)[]).filter((k) => col[k] >= 0) };
}

/** Key used to spot the same household in an import: flat + name, ignoring case and spaces. */
export const memberKey = (m: { name: string; unit?: string | null }) => `${(m.unit ?? "").replace(/\s+/g, "").toLowerCase()}|${m.name.replace(/\s+/g, " ").trim().toLowerCase()}`;
