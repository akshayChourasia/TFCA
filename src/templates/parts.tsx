import type { CSSProperties, ReactNode } from "react";
import type { BrandKit } from "@/lib/brand";
import { CONTENT } from "./geometry";

export const str = (d: Record<string, unknown>, k: string, fallback = ""): string =>
  typeof d[k] === "string" ? (d[k] as string) : fallback;

export const list = <T = Record<string, unknown>,>(d: Record<string, unknown>, k: string): T[] =>
  Array.isArray(d[k]) ? (d[k] as T[]) : [];

export function Masthead({ brand, size }: { brand: BrandKit; size: "sm" | "lg" }) {
  const lines = brand.masthead;
  const big = lines[lines.length - 1];
  const small = lines.slice(0, -1);
  return (
    <div className={`mag-masthead mag-masthead-${size}`}>
      <div className="mag-masthead-small">
        {small.map((l, i) => (
          <div key={i} className={i === small.length - 1 ? "mag-masthead-strong" : undefined}>
            {l}
          </div>
        ))}
      </div>
      <div className="mag-masthead-big">{big}</div>
    </div>
  );
}

/**
 * How one image sits in its frame on this page, set from "Size & crop" in the editor.
 * Stored next to the image field as `${key}Fit`.
 */
export type ImgFit = {
  /** "fill" crops to fill the frame (default); "fit" shows the whole image. */
  mode?: "fill" | "fit";
  /** Percent, 100 = no zoom. */
  zoom?: number;
  /** Focus point in percent from the left and top. */
  x?: number;
  y?: number;
  /** Frame height in mm, for frames that can be resized. */
  h?: number;
};

export const fitOf = (d: Record<string, unknown>, key: string): ImgFit => {
  const v = d[`${key}Fit`];
  return v && typeof v === "object" ? (v as ImgFit) : {};
};

/** Frame height in mm: the page's own setting, kept inside the allowed range, else the template default. */
export const frameH = (fit: ImgFit, range: { min: number; max: number; default: number }) =>
  typeof fit.h === "number" ? Math.min(range.max, Math.max(range.min, fit.h)) : range.default;

/** An image, or a labelled grey placeholder while the photo is missing. */
export function Img({ src, label, style, fit }: { src: string; label: string; style?: CSSProperties; fit?: ImgFit }) {
  if (!src) {
    return (
      <div className="mag-placeholder" style={style} data-missing-image={label}>
        {label}
      </div>
    );
  }
  const mode = fit?.mode ?? "fill";
  const zoom = Math.min(400, Math.max(50, fit?.zoom ?? 100));
  const x = Math.min(100, Math.max(0, fit?.x ?? 50));
  const y = Math.min(100, Math.max(0, fit?.y ?? 50));
  if (!fit || (mode === "fill" && zoom === 100 && x === 50 && y === 50)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={label} style={{ objectFit: "cover", display: "block", ...style }} />;
  }
  // The frame keeps its size and clips; the picture inside is fitted, zoomed and moved.
  return (
    <div style={{ overflow: "hidden", position: "relative", ...style }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={label}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          maxWidth: "none",
          display: "block",
          objectFit: mode === "fit" ? "contain" : "cover",
          objectPosition: `${x}% ${y}%`,
          transform: zoom === 100 ? undefined : `scale(${zoom / 100})`,
          transformOrigin: `${x}% ${y}%`,
        }}
      />
    </div>
  );
}

/**
 * The area inside the standard frame. Marked so the preview and the PDF
 * preflight can detect text that does not fit.
 */
export function ContentArea({ even, children, style }: { even: boolean; children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      className="mag-content"
      data-overflow-check
      style={{
        top: `${CONTENT.top}mm`,
        bottom: `${CONTENT.bottom}mm`,
        left: `${even ? CONTENT.outer : CONTENT.inner}mm`,
        right: `${even ? CONTENT.inner : CONTENT.outer}mm`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/**
 * Light markup for article bodies, so the team can paste text from WhatsApp or Word:
 *   blank line   → new paragraph
 *   ## Heading   → sub-heading
 *   > Quote      → pull quote
 *   - item       → bullet
 */
export function Prose({ text }: { text: string }) {
  // A "## " line is always its own block, even with no blank line after it.
  const blocks = text.replace(/\r\n/g, "\n").replace(/^(## .*)$/gm, "$1\n").split(/\n\s*\n/);
  return (
    <>
      {blocks.map((raw, i) => {
        const block = raw.trim();
        if (!block) return null;
        if (block.startsWith("## ")) return <h3 key={i}>{block.slice(3)}</h3>;
        if (block.startsWith("> "))
          return (
            <blockquote key={i} className="mag-pullquote">
              “{block.replace(/^>\s?/gm, "").trim()}”
            </blockquote>
          );
        if (block.split("\n").every((l) => l.trim().startsWith("| ")))
          return (
            <p key={i} className="mag-poem">
              {block.split("\n").map((l, j) => (
                <span key={j}>
                  {l.trim().slice(2)}
                  <br />
                </span>
              ))}
            </p>
          );
        if (block.split("\n").every((l) => l.trim().startsWith("- ")))
          return (
            <ul key={i}>
              {block.split("\n").map((l, j) => (
                <li key={j}>{l.trim().slice(2)}</li>
              ))}
            </ul>
          );
        return <p key={i}>{block}</p>;
      })}
    </>
  );
}
