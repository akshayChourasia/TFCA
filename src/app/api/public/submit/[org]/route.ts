import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { checkFiles, createSubmission, currentIssueId, entriesWindow } from "@/lib/submission-store";
import { CATEGORIES, LANGUAGES, formatNumber } from "@/lib/submissions";
import { normalizePhone } from "@/lib/password";

export const runtime = "nodejs";

// Simple per-address limit: 10 submissions an hour.
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 10;
}

const formSchema = z
  .object({
    name: z.string().trim().min(1, "Please enter your name").max(120),
    unit: z.string().trim().min(1, "Please enter your flat or villa number").max(40),
    phone: z.string().transform(normalizePhone).refine((p) => p.length === 10, "Enter a 10-digit mobile number"),
    email: z.string().trim().max(200).optional(),
    category: z.enum(Object.keys(CATEGORIES) as [keyof typeof CATEGORIES]),
    language: z.enum(Object.keys(LANGUAGES) as [keyof typeof LANGUAGES]),
    title: z.string().trim().min(1, "Please give it a title").max(200),
    body: z.string().max(20000).default(""),
    consent: z.literal("on", { message: "Please give permission to print and share it" }),
    isMinor: z.string().optional(),
    parentName: z.string().trim().max(120).optional(),
    website: z.string().optional(), // honeypot
  })
  .refine((v) => v.isMinor !== "on" || !!v.parentName, { message: "A parent's name is needed for anyone under 18", path: ["parentName"] });

/** Public submission form endpoint: /submit/<township> posts here. No login. */
export async function POST(req: Request, ctx: RouteContext<"/api/public/submit/[org]">) {
  const { org: slug } = await ctx.params;
  const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.slug, slug) });
  if (!org) return Response.json({ error: "Unknown township" }, { status: 404 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (limited(ip)) return Response.json({ error: "Too many submissions from here. Please try again later." }, { status: 429 });
  if ((await entriesWindow(org.id)).closed) return Response.json({ error: "Entries for this year's magazine have closed. Thank you!" }, { status: 403 });

  const form = await req.formData();
  const fields = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
  const parsed = formSchema.safeParse(fields);
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Check the form" }, { status: 400 });
  const v = parsed.data;
  if (v.website) return Response.json({ ok: true, number: "#000" }); // bot
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  const fileError = checkFiles(files);
  if (fileError) return Response.json({ error: fileError }, { status: 400 });
  if (!v.body.trim() && files.length === 0) return Response.json({ error: "Add some text or at least one photo." }, { status: 400 });

  const row = await createSubmission(
    org,
    {
      title: v.title,
      authorName: v.name,
      unit: v.unit,
      phone: v.phone,
      email: v.email || null,
      category: v.category,
      language: v.language,
      source: "form",
      body: v.body.trim(),
      consent: true,
      isMinor: v.isMinor === "on",
      parentName: v.parentName || null,
      issueId: await currentIssueId(org.id),
    },
    files,
  );
  return Response.json({ ok: true, number: formatNumber(row.number) });
}
