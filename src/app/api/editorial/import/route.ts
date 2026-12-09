import mammoth from "mammoth";
import { requirePermission } from "@/lib/auth";
import { isHindi } from "@/lib/editorial";
import { createSubmission, currentIssueId } from "@/lib/submission-store";

export const runtime = "nodejs";

const MAX_DOCS = 20;
const MAX_DOC_BYTES = 10 * 1024 * 1024;

/**
 * Bulk import of Word files. Each .docx becomes one entry: the first line is
 * the title, the rest is the text. Optional "Name:" and "Flat:" lines near the
 * top fill in the resident. Consent starts unticked until an editor checks it.
 */
export async function POST(req: Request) {
  let user;
  try {
    user = await requirePermission("pages.edit");
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 403 });
  }
  const form = await req.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return Response.json({ error: "Choose at least one .docx file." }, { status: 400 });
  if (files.length > MAX_DOCS) return Response.json({ error: `Import at most ${MAX_DOCS} files at once.` }, { status: 400 });
  for (const f of files) {
    if (!f.name.toLowerCase().endsWith(".docx")) return Response.json({ error: `${f.name}: only .docx files can be imported.` }, { status: 400 });
    if (f.size > MAX_DOC_BYTES) return Response.json({ error: `${f.name} is larger than 10 MB.` }, { status: 400 });
  }
  const issueId = await currentIssueId(user.org.id);
  const created: { id: string; number: number; title: string }[] = [];
  const failed: { file: string; error: string }[] = [];
  for (const f of files) {
    try {
      const { value } = await mammoth.extractRawText({ buffer: Buffer.from(await f.arrayBuffer()) });
      const parsed = parseDoc(value, f.name);
      const row = await createSubmission(
        user.org,
        {
          ...parsed,
          category: "article",
          language: isHindi(parsed.body || parsed.title) ? "hi" : "en",
          source: "docx",
          consent: false,
          isMinor: false,
          issueId,
        },
        [],
      );
      created.push({ id: row.id, number: row.number, title: row.title });
    } catch (e) {
      failed.push({ file: f.name, error: (e as Error).message.slice(0, 200) });
    }
  }
  return Response.json({ ok: true, created, failed });
}

function parseDoc(raw: string, fileName: string) {
  const lines = raw.replace(/\r/g, "").split("\n");
  let authorName = "";
  let unit = "";
  const rest: string[] = [];
  let title = "";
  // "Name:" and "Flat:" lines are read anywhere in the first few lines.
  let seen = 0;
  for (const line of lines) {
    const t = line.trim();
    if (t) seen++;
    const head = seen <= 5;
    const name = head && t.match(/^(?:name|नाम)\s*[:：-]\s*(.+)$/i);
    const flat = head && t.match(/^(?:flat|unit|फ्लैट)\s*[:：-]\s*(.+)$/i);
    if (name) authorName = name[1].trim();
    else if (flat) unit = flat[1].trim();
    else if (!title && t) title = t;
    else if (title) rest.push(line);
  }
  const body = rest.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return {
    title: (title || fileName.replace(/\.docx$/i, "")).slice(0, 200),
    authorName: (authorName || "Unknown resident").slice(0, 120),
    unit: unit.slice(0, 40) || null,
    body: body.slice(0, 60_000),
  };
}
