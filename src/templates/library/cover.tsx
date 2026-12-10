import type { TemplateDef } from "../types";
import { Img, Masthead, fitOf, list, str } from "../parts";

export const cover: TemplateDef = {
  key: "cover",
  name: "Cover",
  description: "Masthead, edition badge, full-bleed hero photo and the five pillars.",
  frame: "none",
  fields: [
    {
      key: "heroImage",
      label: "Hero photo (full bleed)",
      type: "image",
      tip: "Fills the whole cover and runs 3 mm past every edge. Use a tall (portrait) image, at least 2560 × 3620 px. Keep the important part in the middle: the masthead covers the top and the maroon band covers the bottom quarter.",
    },
    {
      key: "logo",
      label: "Association logo (round, top left)",
      type: "image",
      tip: "Shown as a 24 mm circle at the top left. Use a square image, at least 300 × 300 px, with the logo centred; the corners are cut off.",
    },
    { key: "logoCaption", label: "Logo caption", type: "text", placeholder: "TREASURE FANTASY CRICKET ASSOCIATION" },
    { key: "badgeTop", label: "Badge line 1", type: "text", placeholder: "वार्षिक विशेषांक" },
    { key: "badgeNote", label: "Badge line 2", type: "text", placeholder: "द्वितीय संस्करण" },
    { key: "subtitle", label: "Subtitle", type: "text" },
    { key: "strapline", label: "Strapline (use | between parts)", type: "text" },
    {
      key: "pillars",
      label: "Pillars",
      type: "list",
      itemLabel: "Pillar",
      itemFields: [
        { key: "label", label: "Label", type: "text" },
        { key: "icon", label: "Icon (people, book, leaf, star or heart)", type: "text" },
      ],
    },
    { key: "footerLine", label: "Footer line", type: "text" },
  ],
  defaults: {
    heroImage: "",
    logo: "",
    logoCaption: "",
    badgeTop: "वार्षिक विशेषांक",
    badgeNote: "द्वितीय संस्करण",
    subtitle: "AN ANNUAL MAGAZINE BY TFCA",
    strapline: "हमारे लोग | हमारी कहानियाँ | हमारा Treasure",
    pillars: [
      { label: "PEOPLE", icon: "people" },
      { label: "KNOWLEDGE", icon: "book" },
      { label: "CULTURE", icon: "leaf" },
      { label: "ACHIEVEMENTS", icon: "star" },
      { label: "COMMUNITY", icon: "heart" },
    ],
    footerLine: "TOGETHER FOR A BRIGHTER TOMORROW",
  },
  titleOf: () => "Cover",
  render: (d, ctx) => (
    <div className="tpl-cover">
      <Img src={str(d, "heroImage")} label="Hero photo" fit={fitOf(d, "heroImage")} style={{ position: "absolute", top: "calc(-1 * var(--bleed, 0mm))", left: "calc(-1 * var(--bleed, 0mm))", width: "calc(100% + 2 * var(--bleed, 0mm))", height: "calc(100% + 2 * var(--bleed, 0mm))", maxWidth: "none" }} />
      <div className="tpl-cover-sky bleed-top" />
      {str(d, "logo") || str(d, "logoCaption") ? (
        <div className="tpl-cover-logo">
          {str(d, "logo") ? <Img src={str(d, "logo")} label="Logo" fit={fitOf(d, "logo")} style={{ width: "24mm", height: "24mm", borderRadius: "50%" }} /> : null}
          {str(d, "logoCaption") ? <div>{str(d, "logoCaption")}</div> : null}
        </div>
      ) : null}
      <div className="tpl-cover-badge">
        <div>{str(d, "badgeTop")}</div>
        <div className="tpl-cover-year">{ctx.issue.year}</div>
        <div className="tpl-cover-note">“{str(d, "badgeNote")}”</div>
      </div>
      <div className="tpl-cover-mast">
        <Masthead brand={ctx.brand} size="lg" />
        <div className="tpl-cover-sub">{str(d, "subtitle")}</div>
        <div className="tpl-cover-strap">
          {str(d, "strapline")
            .split("|")
            .map((s, i) => (
              <span key={i}>{s.trim()}</span>
            ))}
        </div>
      </div>
      <div className="tpl-cover-base bleed-bottom">
        <svg className="tpl-cover-swoosh" viewBox="0 0 200 70" preserveAspectRatio="none" aria-hidden>
          <path d="M0 22 C60 18 130 8 200 0 V70 H0Z" fill="var(--cover-base, #7d1526)" />
          <path d="M0 22 C60 18 130 8 200 0" stroke="#f1d08a" strokeWidth="2.2" fill="none" vectorEffect="non-scaling-stroke" />
          <path d="M0 16 C60 13 130 4 200 -4" stroke="#fff4dc" strokeWidth="1" fill="none" opacity="0.8" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="tpl-cover-pillars">
          {list<{ label: string; icon?: string }>(d, "pillars").map((p, i) => (
            <span key={i}>
              <PillarIcon name={p.icon ?? ""} />
              {p.label}
            </span>
          ))}
        </div>
        <div className="tpl-cover-footer">{str(d, "footerLine")}</div>
      </div>
    </div>
  ),
};

/** Simple line icons for the cover's pillars, drawn inline so they print without a web font. */
function PillarIcon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    people: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 20c0-3.3 2.7-6 6-6s6 2.7 6 6M10 20c0-3.3 2.7-6 6-6s6 2.7 6 6",
    book: "M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1V5Zm9 1v14",
    leaf: "M12 21c-5-3-7-7-5-12 1-3 4-5 8-6-1 4 1 7 1 10 0 4-2 6-4 8Zm0 0c0-5 1-9 3-12",
    star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z",
    heart: "M12 20s-8-4.6-8-10.2C4 7 6 5 8.5 5c1.6 0 2.8.8 3.5 2 .7-1.2 1.9-2 3.5-2C18 5 20 7 20 9.8 20 15.4 12 20 12 20Z",
  };
  const d = paths[name.trim().toLowerCase()];
  if (!d) return null;
  return (
    <svg className="tpl-cover-icon" viewBox="0 0 24 24" aria-hidden>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
