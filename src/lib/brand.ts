/** Per-township look: masthead, colours and fonts. Stored on the organisation. */
export type BrandKit = {
  /** Masthead lines, e.g. ["TFCA's", "TREASURE KI", "अभिव्यक्ति"]. Last line is the large Devanagari word. */
  masthead: string[];
  tagline: string;
  logoUrl?: string;
  colors: {
    primary: string; // deep maroon used for headings and bars
    band: string; // light header/footer band
    accent: string; // pull quotes, numbers
    text: string;
  };
  fonts: {
    body: string;
    heading: string;
  };
};

export const defaultBrand: BrandKit = {
  masthead: ["TFCA's", "TREASURE KI", "अभिव्यक्ति"],
  tagline: "THE COMMUNITY MAGAZINE",
  colors: {
    primary: "#8b1e2d",
    band: "#bcd8f2",
    accent: "#1f5fa8",
    text: "#1d1d1f",
  },
  fonts: {
    body: "'Noto Serif Devanagari', serif",
    heading: "'Mukta', 'Noto Serif Devanagari', sans-serif",
  },
};

export const FONT_PAIRS = [
  { key: "classic", label: "Classic: serif text, clean headings", body: "'Noto Serif Devanagari', serif", heading: "'Mukta', 'Noto Serif Devanagari', sans-serif" },
  { key: "modern", label: "Modern: clean text and headings", body: "'Mukta', sans-serif", heading: "'Mukta', sans-serif" },
  { key: "traditional", label: "Traditional: serif throughout", body: "'Noto Serif Devanagari', serif", heading: "'Noto Serif Devanagari', serif" },
] as const;

export const PALETTES: { name: string; colors: BrandKit["colors"] }[] = [
  { name: "Maroon and sky (TFCA)", colors: defaultBrand.colors },
  { name: "Forest and cream", colors: { primary: "#1f5130", band: "#e8dfc4", accent: "#a0522d", text: "#1d1d1f" } },
  { name: "Navy and saffron", colors: { primary: "#1d2b4f", band: "#f9d9a8", accent: "#c2410c", text: "#1d1d1f" } },
];

const rgb = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** WCAG contrast ratio between two colours (1 to 21). */
export function contrast(a: string, b: string) {
  const lum = (hex: string) => {
    const c = rgb(hex);
    if (!c) return 0;
    const [r, g, bl] = c.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return Math.round(((x + 0.05) / (y + 0.05)) * 10) / 10;
}

/** Very vivid screen colours (bright greens, blues, oranges) come out duller in CMYK print. */
export function printsDuller(hex: string) {
  const c = rgb(hex);
  if (!c) return false;
  const max = Math.max(...c) / 255;
  const min = Math.min(...c) / 255;
  const l = (max + min) / 2;
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  return s > 0.85 && l > 0.35 && l < 0.7;
}
