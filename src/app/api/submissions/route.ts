import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { normalizePhone } from "@/lib/password";
import { checkFiles, createSubmission, currentIssueId } from "@/lib/submission-store";
import { CATEGORIES, LANGUAGES, formatNumber } from "@/lib/submissions";

export const runtime = "nodejs";

const schema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  unit: z.string().trim().max(40).optional(),
  phone: z.string().optional(),
  category: z.enum(Object.keys(CATEGORIES) as [keyof typeof CATEGORIES]),
  language: z.enum(Object.keys(LANGUAGES) as [keyof typeof LANGUAGES]),
  source: z.enum(["paper", "whatsapp", "email"]),
  title: z.string().trim().min(1, "Title is required").max(200),
  body: z.string().max(20000).default(""),
  consent: z.string().optional(),
  isMinor: z.string().optional(),
  parentName: z.string().trim().max(120).optional(),
});

/** Team entry of a submission that came on paper, WhatsApp or email. */
export async function POST(req: Request) {
  let user;
  try {
    user = await requirePermission("pages.edit");
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 403 });
  }
  const form = await req.formData();
  const parsed = schema.safeParse(Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  const v = parsed.data;
  if (v.isMinor === "on" && !v.parentName) return Response.json({ error: "A parent's name is needed for anyone under 18" }, { status: 400 });
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  const fileError = checkFiles(files);
  if (fileError) return Response.json({ error: fileError }, { status: 400 });
  const phone = v.phone ? normalizePhone(v.phone) : "";
  const row = await createSubmission(
    user.org,
    {
      title: v.title,
      authorName: v.name,
      unit: v.unit,
      phone: phone.length === 10 ? phone : null,
      category: v.category,
      language: v.language,
      source: v.source,
      body: v.body.trim(),
      consent: v.consent === "on",
      isMinor: v.isMinor === "on",
      parentName: v.parentName,
      issueId: await currentIssueId(user.org.id),
    },
    files,
  );
  return Response.json({ ok: true, id: row.id, number: formatNumber(row.number) });
}
