import type { TemplateDef } from "../types";
import { ContentArea, Img, Prose, fitOf, frameH, str } from "../parts";

const IMAGE_FRAME = { min: 30, max: 220, default: 62 };

export const article: TemplateDef = {
  key: "article",
  name: "Article",
  description: "Knowledge or culture article: headline, author, optional image, two columns.",
  frame: "standard",
  defaultSection: "Knowledge",
  fields: [
    { key: "title", label: "Headline", type: "text" },
    { key: "author", label: "Author", type: "text" },
    {
      key: "image",
      label: "Image",
      type: "image",
      frame: IMAGE_FRAME,
      tip: "Opening image at the top of the text: one column wide (about 85 mm) and 62 mm tall in two-column layout, full width and 90 mm tall in one column, unless you change it. Use a landscape image, at least 1200 × 800 px.",
    },
    { key: "columns", label: "Columns", type: "select", options: [{ value: "2", label: "Two columns" }, { value: "1", label: "One column" }] },
    { key: "body", label: "Text", type: "textarea", rows: 16, help: "Blank line = new paragraph · ## Sub-heading · > Pull quote · - Bullet · | Poem line" },
  ],
  defaults: { title: "", author: "", image: "", columns: "2", body: "" },
  titleOf: (d) => str(d, "title") || "Article",
  render: (d, ctx) => (
    <ContentArea even={ctx.pageNumber % 2 === 0}>
      <div className="tpl-story tpl-article">
        <header className="tpl-story-head">
          <h1>{str(d, "title")}</h1>
          {str(d, "author") && <div className="tpl-story-role">— {str(d, "author")}</div>}
        </header>
        <div className={str(d, "columns", "2") === "2" ? "mag-columns" : "mag-onecol"}>
          {str(d, "image") && (
            <figure className="tpl-story-photo">
              <Img
                src={str(d, "image")}
                label="Image"
                fit={fitOf(d, "image")}
                style={{ width: "100%", height: `${frameH(fitOf(d, "image"), { ...IMAGE_FRAME, default: str(d, "columns", "2") === "2" ? 62 : 90 })}mm` }}
              />
            </figure>
          )}
          <div className="mag-prose">
            <Prose text={str(d, "body")} />
          </div>
        </div>
      </div>
    </ContentArea>
  ),
};
