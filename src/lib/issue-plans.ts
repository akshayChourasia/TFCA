/**
 * Issue templates: a whole page plan (order, page designs, sections, headlines,
 * ad layouts) that a new issue can start from. Built-in plans live here; any
 * issue can also be saved as an issue template (issue_templates table).
 */

export type PlanPage = { templateKey: string; section: string | null; data: Record<string, unknown> };
export type IssuePlan = { key: string; name: string; description: string; pages: PlanPage[]; orgSlugs?: string[] };

import { SAMPLE_AD_ART, SAMPLE_COVER, SAMPLE_PAGES, sampleKey } from "./samples/tfca-2026";
import { MORE_TEXT } from "./samples/tfca-2026-more";
import { MORE_TEXT_2 } from "./samples/tfca-2026-more2";
import { MORE_TEXT_3 } from "./samples/tfca-2026-more3";

const T = "TFCA";
const BT = "Beyond Treasure...";
// The 2026 issue prints "TFCA" in the header of every page that isn't a Beyond Treasure profile.
const K = T;
const C = T;

const ad = (layout: "full" | "halves" | "half-quarters" | "quarters", ...advertisers: string[]): PlanPage => ({
  templateKey: "ads",
  section: T,
  data: { layout, slots: advertisers.map((advertiser) => ({ advertiser, artwork: "" })) },
});
const article = (title: string, section = K): PlanPage => ({ templateKey: "article", section, data: { title, columns: "2" } });
const story = (personName: string, title = "", personRole = ""): PlanPage => ({
  templateKey: "story",
  section: BT,
  data: { personName, title, personRole },
});
const collage = (title: string): PlanPage => ({ templateKey: "collage", section: C, data: { title } });

/**
 * Treasure Ki Abhivyakti 2026, page by page as printed: cover, inside front
 * cover, pages 1 to 65, back cover (68 pages, 17 sheets).
 */
const TFCA_2026: PlanPage[] = [
  { templateKey: "cover", section: null, data: {} },
  ad("full", "The Home Interworld (गृह सजावट केन्द्र)"), // inside front cover
  { templateKey: "contents", section: "अनुक्रमणिका", data: { title: "अनुक्रमणिका · Editorial" } }, // 1
  { templateKey: "team", section: T, data: { title: "CONCEPT | VISION | CREATORS | EDITORS" } }, // 2
  ad("full", "Aastik Infrastructure Constructions"), // 3
  ad("full", "Meera Jewels"), // 4
  article("प्रथम संस्करण: Beyond Treasure के व्यक्तित्व", BT), // 5
  story("श्रेया गुप्ता और श्रेष्ठा गुप्ता", "दो बहनों की उड़ान: IIT तक का गौरवशाली सफर"), // 6
  story("भूपेश सोनी", "एक अनंत आशावादी", "Executive Director, Zenith Drugs Ltd."), // 7
  ad("full", "Transolar (Transcore Industries)"), // 8
  article("नद से नदी तक"), // 9
  article("नद से नदी तक (जारी)"), // 10
  story("जयराम पाटीदार", "छोटी शुरुआत से कारोबार की लंबी पारी तक"), // 11
  story("जयराम पाटीदार", "(जारी)"), // 12
  story("केतन बामनिया"), // 13
  story("मोनिका बामनिया", "बामनिया परिवार"), // 14
  ad("full", "Pravesh Construction"), // 15
  article("14 लोकों का रहस्य"), // 16
  article("14 लोकों का रहस्य (जारी)"), // 17
  story("सुरेश दुबे (बाबूजी)"), // 18
  story("सुरेश दुबे (बाबूजी)", "(जारी)"), // 19
  story("साक्षी जैन"), // 20
  story("साक्षी जैन", "(जारी)"), // 21
  ad("full", "Rental Dresses by Ruhi"), // 22
  article("आयुर्वेद: हर मौसम का आहार और विहार"), // 23
  ad("halves", "Fitness Empire", "Kunwar"), // 24
  article("Digital Security in the Age of AI"), // 25
  article("Food Adulteration: खाने में मिलावट"), // 26
  article("Food Adulteration (जारी)"), // 27
  story("श्रीमती रश्मि नाईक"), // 28
  ad("halves", "Weight Management Nutrition Centre", "Jaya"), // 29
  article("TFCA Calendar 2026-27", C), // 30
  collage("TFCA गरबा"), // 31
  collage("TFCA Group Activities"), // 32
  collage("TFCA Group Activities (2)"), // 33
  article("TFCA Tournament Winners List", C), // 34
  article("वास्तु"), // 35
  story("विपिन पाटीदार"), // 36
  story("नितिन पाटीदार"), // 37
  ad("half-quarters", "Little Genius International School", "Shringar", "Ambika Medical Store"), // 38
  story("हितेश पाटीदार"), // 39
  story("काव्या पाटीदार"), // 40
  ad("full", "सुख-समृद्धि रियल एस्टेट"), // 41
  ad("full", "Graham"), // 42
  ad("full", "KP Real Estate"), // 43
  story("प्रद्युम्न सोनी"), // 44
  ad("full", "Yoga and Wellness Classes"), // 45
  ad("halves", "Shri Krupa", "Chouhan Builders"), // 46
  article("Career Guidance"), // 47
  ad("quarters", "Poonam Boutique", "Mekhalin Tutorials", "Sharma Electricals", "Annapurna Tiffin"), // 48
  article("नर्मदा नदी"), // 49
  ad("halves", "Bada Paisaa", "Bright Dream Career"), // 50
  article("RRCAT"), // 51
  ad("full", "Think Solar"), // 52
  article("तिलक"), // 53
  ad("halves", "Satguru Steels", "Anusha Paharia Designs"), // 54
  ad("halves", "Shree Rewa Electricals", "Raag Ragini Musical Group"), // 55
  { templateKey: "directory", section: "Directory", data: { title: "टेलीफोन डायरेक्टरी", from: "1", count: "60" } }, // 56
  { templateKey: "directory", section: "Directory", data: { title: "टेलीफोन डायरेक्टरी", from: "61", count: "60" } }, // 57
  article("ग्यारस: उपवास से उपासना तक"), // 58
  article("ग्यारस (जारी)"), // 59
  article("TFCA 501 कन्या पूजन", C), // 60
  article("TFCA गरबा नाइट", C), // 61
  article("Mobile Detox"), // 62
  article("Mobile Detox (जारी)"), // 63
  ad("full", "Royal Touch Restaurant"), // 64
  article("Treasure की अभिव्यक्ति 2027: अपनी रचनाएँ भेजें", T), // 65
  ad("halves", "Goodwill Realtors", "SV Associates"), // back cover
];

/** The 2026 plan with sample text, poems, placeholder photos and placeholder ads filled in. */
const withSamples = (pages: PlanPage[]): PlanPage[] =>
  pages.map((p) => {
    if (p.templateKey === "cover") return { ...p, data: { ...p.data, ...SAMPLE_COVER } };
    if (p.templateKey === "ads") {
      const slots = (p.data.slots as { advertiser: string }[]).map((s) => ({ advertiser: s.advertiser, artwork: SAMPLE_AD_ART[s.advertiser] ?? "" }));
      return { ...p, data: { ...p.data, slots } };
    }
    const key = sampleKey(p.templateKey, p.data);
    const extra = SAMPLE_PAGES[key];
    if (!extra) return p;
    const more = MORE_TEXT[key];
    const body = [extra.body, more, MORE_TEXT_2[key], MORE_TEXT_3[key]].filter(Boolean).join("\n\n");
    return { ...p, data: { ...p.data, ...extra, ...(body ? { body } : {}) } };
  });

/** The same plan with every headline and advertiser left empty, for any township. */
const blankOf = (pages: PlanPage[]): PlanPage[] =>
  pages.map((p) => ({
    ...p,
    data:
      p.templateKey === "ads"
        ? { layout: p.data.layout, slots: (p.data.slots as unknown[]).map(() => ({ advertiser: "", artwork: "" })) }
        : ["contents", "team", "directory"].includes(p.templateKey)
          ? p.data
          : {},
  }));

export const BUILT_IN_PLANS: IssuePlan[] = [
  {
    key: "tfca-2026",
    name: "Treasure Ki Abhivyakti 2026 (68 pages)",
    description:
      "The 2026 issue's page order, sections, headlines and advertisers, filled with sample text, poems, placeholder photos and placeholder ads to replace.",
    pages: withSamples(TFCA_2026),
    orgSlugs: ["tfca"],
  },
  {
    key: "annual-68",
    name: "Annual magazine, 68 pages",
    description: "Cover, contents, team, 10 profile stories, articles, ad pages, photo collages and a 2-page directory. Headlines left empty.",
    pages: blankOf(TFCA_2026),
  },
];

export const plansFor = (orgSlug: string) => BUILT_IN_PLANS.filter((p) => !p.orgSlugs || p.orgSlugs.includes(orgSlug));

/** What of a page carries over into a saved issue template: its design, section, headline and ad layout, never the text or photos. */
export function planPageOf(p: { templateKey: string; section: string | null; data: Record<string, unknown> }): PlanPage {
  const d = p.data;
  const keep: Record<string, unknown> = {};
  if (["contents", "team", "directory"].includes(p.templateKey)) Object.assign(keep, d);
  for (const k of ["title", "personName", "personRole", "columns"]) if (typeof d[k] === "string" && d[k]) keep[k] = d[k];
  if (p.templateKey === "ads") {
    if (typeof d.layout === "string") keep.layout = d.layout;
    if (Array.isArray(d.slots)) keep.slots = d.slots.map((s) => ({ advertiser: (s as { advertiser?: string })?.advertiser ?? "", artwork: "" }));
  }
  delete keep.__freeBase;
  return { templateKey: p.templateKey, section: p.section, data: keep };
}
