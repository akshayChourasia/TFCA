/** House style, sign-off and word-budget helpers for the Editorial desk. Safe to import in client components. */

/** A township spelling rule: replace a whole word or phrase, with a reason shown to editors. */
export type StyleRule = { id: string; find: string; replace: string; note: string };

export const SIGNOFF_ITEMS = {
  facts: { label: "Facts and dates checked", help: "Names, dates and events match the township's records." },
  consent: { label: "Resident consent verified", help: "Written permission to print and share online (a parent's for under-18s)." },
  photo: { label: "Photos good enough to print", help: "300 dpi at the size they will print, or no photos." },
  style: { label: "House style applied", help: "Punctuation and township spellings follow the style guide." },
} as const;
export type SignoffKey = keyof typeof SIGNOFF_ITEMS;
export type Signoff = Partial<Record<SignoffKey, { by: string; at: string }>>;

export const signoffDone = (s: Signoff) => (Object.keys(SIGNOFF_ITEMS) as SignoffKey[]).every((k) => s[k]);

/**
 * About how many words fit on one page of each template, in the house body
 * size. A guide for editors, not a hard limit.
 */
export const WORD_BUDGET: Record<string, number> = { article: 450, story: 350, collage: 60 };

export type Flag = { start: number; end: number; kind: "danda" | "spacing" | "rule"; message: string; fix: string };

const DEVANAGARI = /[ऀ-ॿ]/;
const LETTER = "[\\p{L}\\p{M}]";

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function ruleRegex(find: string) {
  return new RegExp(`(?<!${LETTER})${escape(find)}(?!${LETTER})`, "gu");
}

/** Problems in a text, in order. Used to highlight the original and the edit. */
export function checkText(text: string, rules: StyleRule[]): Flag[] {
  const flags: Flag[] = [];
  // A Roman full stop ending a Hindi sentence should be a danda (।).
  for (const m of text.matchAll(/([ऀ-ॿ])(\s*)\.(?!\.)/g)) {
    const start = m.index! + m[1].length;
    flags.push({ start, end: start + m[2].length + 1, kind: "danda", message: "Use a danda (।) after Hindi text", fix: "।" });
  }
  // A space before a danda or a comma.
  for (const m of text.matchAll(/[ \t]+(?=[।,])/g)) {
    flags.push({ start: m.index!, end: m.index! + m[0].length, kind: "spacing", message: "No space before punctuation", fix: "" });
  }
  for (const m of text.matchAll(/ {2,}/g)) {
    flags.push({ start: m.index!, end: m.index! + m[0].length, kind: "spacing", message: "Double space", fix: " " });
  }
  for (const r of rules) {
    if (!r.find.trim()) continue;
    for (const m of text.matchAll(ruleRegex(r.find))) {
      flags.push({ start: m.index!, end: m.index! + m[0].length, kind: "rule", message: r.note || `Write “${r.replace}”`, fix: r.replace });
    }
  }
  flags.sort((a, b) => a.start - b.start || b.end - a.end);
  // Drop overlaps so highlights never nest.
  const out: Flag[] = [];
  for (const f of flags) if (!out.length || f.start >= out[out.length - 1].end) out.push(f);
  return out;
}

/** Applies every fix. Returns the new text and how many fixes of each kind were made. */
export function applyHouseStyle(text: string, rules: StyleRule[]) {
  const flags = checkText(text, rules);
  const counts = { danda: 0, spacing: 0, rule: 0 };
  let out = "";
  let at = 0;
  for (const f of flags) {
    out += text.slice(at, f.start) + f.fix;
    at = f.end;
    counts[f.kind]++;
  }
  out += text.slice(at);
  return { text: out, counts, total: flags.length };
}

export const isHindi = (s: string) => {
  const letters = s.match(/\p{L}/gu) ?? [];
  if (!letters.length) return false;
  return letters.filter((c) => DEVANAGARI.test(c)).length / letters.length > 0.3;
};

export type DiffPart = { kind: "same" | "add" | "del"; text: string };

/** Word-level difference between two texts. Returns null when they are too long to compare quickly. */
export function diffWords(a: string, b: string): DiffPart[] | null {
  const ta = a.split(/(\s+)/).filter(Boolean);
  const tb = b.split(/(\s+)/).filter(Boolean);
  const n = ta.length;
  const m = tb.length;
  if (n * m > 9_000_000) return null;
  const dp = new Uint32Array((n + 1) * (m + 1));
  const w = m + 1;
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i * w + j] = ta[i] === tb[j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
  const parts: DiffPart[] = [];
  const push = (kind: DiffPart["kind"], text: string) => {
    const last = parts[parts.length - 1];
    if (last && last.kind === kind) last.text += text;
    else parts.push({ kind, text });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (ta[i] === tb[j]) {
      push("same", ta[i]);
      i++;
      j++;
    } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) push("del", ta[i++]);
    else push("add", tb[j++]);
  }
  while (i < n) push("del", ta[i++]);
  while (j < m) push("add", tb[j++]);
  return parts;
}
