import type { TemplateDef } from "../types";
import { ContentArea, Img, Prose, fitOf, frameH, list, str } from "../parts";

const PHOTO_FRAME = { min: 35, max: 200, default: 70 };

/** "Beyond Treasure" resident profile: two-column story, pull quotes, photo and Quick Questions. */
export const story: TemplateDef = {
  key: "story",
  name: "Profile story",
  description: "Two-column Devanagari story with sub-headings, pull quotes, a photo and a Q&A box.",
  frame: "standard",
  defaultSection: "Beyond Treasure...",
  fields: [
    { key: "title", label: "Headline", type: "text" },
    { key: "personName", label: "Person's name", type: "text" },
    { key: "personRole", label: "Role / place", type: "text" },
    { key: "leadQuote", label: "Lead quote", type: "textarea", rows: 2 },
    {
      key: "photo",
      label: "Photo",
      type: "image",
      frame: PHOTO_FRAME,
      tip: "Main photo at the top of the first column: about 85 mm wide and 70 mm tall unless you change it. Use a landscape or square photo, at least 1000 × 800 px, with faces near the middle.",
    },
    { key: "photoCaption", label: "Photo caption", type: "text" },
    {
      key: "body",
      label: "Story",
      type: "textarea",
      rows: 14,
      help: "Blank line = new paragraph · ## Sub-heading · > Pull quote · - Bullet · | Poem line",
    },
    {
      key: "qa",
      label: "Quick questions",
      type: "list",
      itemLabel: "Question",
      itemFields: [
        { key: "q", label: "Question", type: "text" },
        { key: "a", label: "Answer", type: "textarea", rows: 2 },
      ],
    },
  ],
  defaults: {
    title: "संघर्ष से सफलता तक...",
    personName: "",
    personRole: "",
    leadQuote: "",
    photo: "",
    photoCaption: "",
    body: "",
    qa: [],
  },
  titleOf: (d) => str(d, "personName") || str(d, "title") || "Profile story",
  render: (d, ctx) => {
    const qa = list<{ q: string; a: string }>(d, "qa");
    return (
      <ContentArea even={ctx.pageNumber % 2 === 0}>
        <div className="tpl-story">
          <div className="mag-columns">
            <header className="tpl-story-head">
              <h1>{str(d, "title") || str(d, "personName")}</h1>
              {str(d, "title") && str(d, "personName") && <h2>{str(d, "personName")}</h2>}
              {str(d, "personRole") && <div className="tpl-story-role">{str(d, "personRole")}</div>}
            </header>
            {(str(d, "photo") || str(d, "photoCaption")) && (
              <figure className="tpl-story-photo">
                <Img src={str(d, "photo")} label="Photo" fit={fitOf(d, "photo")} style={{ width: "100%", height: `${frameH(fitOf(d, "photo"), PHOTO_FRAME)}mm` }} />
                {str(d, "photoCaption") && <figcaption>{str(d, "photoCaption")}</figcaption>}
              </figure>
            )}
            {str(d, "leadQuote") && <blockquote className="mag-pullquote">“{str(d, "leadQuote")}”</blockquote>}
            <div className="mag-prose">
              <Prose text={str(d, "body")} />
            </div>
            {qa.length > 0 && (
              <section className="tpl-qa">
                <h4>QUICK QUESTIONS</h4>
                {qa.map((item, i) => (
                  <div key={i}>
                    <div className="tpl-qa-q">
                      Q{i + 1}. {item.q}
                    </div>
                    <div className="tpl-qa-a">{item.a}</div>
                  </div>
                ))}
              </section>
            )}
          </div>
        </div>
      </ContentArea>
    );
  },
};
