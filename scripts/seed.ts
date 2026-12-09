/**
 * Creates the TFCA organisation with a sample 2027 issue built from the
 * 2026 layouts. Names and numbers below are sample data, not real residents.
 *   npm run db:seed
 */
import { eq } from "drizzle-orm";
import { db, schema } from "../src/db";
import { defaultBrand } from "../src/lib/brand";
import { hashPassword, tempPassword } from "../src/lib/password";

const SAMPLE_STORY = `उनका जन्म एक छोटे से गाँव में हुआ। बचपन से ही काम के प्रति लगाव रहा और हर काम को उन्होंने सीखने का अवसर माना।

## शुरुआत

सीमित साधनों के बीच उन्होंने अपना पहला व्यवसाय शुरू किया। अनुभव कम था, लेकिन मेहनत, ईमानदारी और कुछ कर दिखाने की ज़िद बहुत थी।

> मेहनत, ईमानदारी और सीखते रहने की सोच ही आगे बढ़ने की असली ताक़त है।

## परिवार — सबसे बड़ी ताक़त

जीवन के हर उतार-चढ़ाव में परिवार ने उनका साथ दिया। उनके लिए असली दौलत पैसा नहीं, परिवार है।

## Treasure Fantasy — एक परिवार

वे मानते हैं कि यहाँ के लोग सिर्फ़ पड़ोसी नहीं, परिवार हैं। खेल, संस्कृति और समाज के लिए TFCA के प्रयास सराहनीय हैं।

## मेरी जीवन सीख

- परिस्थितियाँ चाहे जैसी हों, हौसला कभी मत छोड़ो।
- हर अनुभव कुछ सिखाता है — असफलता भी।
- परिवार, संस्कार और समाज का साथ सबसे बड़ी ताक़त है।`;

async function main() {
  const existing = await db.query.organizations.findFirst({ where: eq(schema.organizations.slug, "tfca") });
  if (existing) {
    console.log("TFCA already seeded; deleting and re-creating sample data.");
    await db.delete(schema.organizations).where(eq(schema.organizations.id, existing.id));
  }

  const [org] = await db
    .insert(schema.organizations)
    .values({
      slug: "tfca",
      name: "Treasure Fantasy Cricket Association",
      shortName: "TFCA",
      brand: defaultBrand,
      billing: { address: "Treasure Fantasy, Indore, Madhya Pradesh", phone: "9000000001", upiId: "tfca@upi" },
      houseStyle: [
        { id: "r1", find: "ट्रेज़र", replace: "ट्रेजर", note: "Township name is written without nukta" },
        { id: "r2", find: "फैमिलीज", replace: "परिवार", note: "Use the Hindi word" },
        { id: "r3", find: "आरडब्ल्यूए", replace: "TFCA", note: "Call the association by its name" },
      ],
    })
    .returning();

  // First admin. Set SEED_ADMIN_PASSWORD to choose the password; otherwise a
  // temporary one is generated and must be changed on first login.
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || tempPassword();
  await db.insert(schema.teamUsers).values({
    orgId: org.id,
    name: "Admin",
    phone: "9000000000",
    role: "admin",
    passwordHash: await hashPassword(adminPassword),
    mustChangePassword: !process.env.SEED_ADMIN_PASSWORD,
  });

  await db.insert(schema.teamUsers).values([
    { orgId: org.id, name: "संपादक एक", phone: "9000000001", role: "chief_editor", creditTitle: "Concept & Vision", creditQuote: "Great ideas become meaningful stories." },
    { orgId: org.id, name: "संपादक दो", phone: "9000000002", role: "designer", creditTitle: "Visual Creator & Photography", creditQuote: "Every picture has a story to tell." },
    { orgId: org.id, name: "संपादक तीन", phone: "9000000003", role: "editor", creditTitle: "Content & Editing", creditQuote: "Words have the power to connect us." },
    { orgId: org.id, name: "संपादक चार", phone: "9000000004", role: "ad_manager", creditTitle: "Concept & Strategy", creditQuote: "Good stories start with a good idea." },
    { orgId: org.id, name: "प्रूफ़रीडर", phone: "9000000005", role: "proofreader", creditTitle: "Proof Reading & Grammar" },
  ]);

  const firstNames: [string, string][] = [["Amit", "अमित"], ["Sunita", "सुनीता"], ["Rajesh", "राजेश"], ["Priya", "प्रिया"], ["Vikas", "विकास"], ["Neha", "नेहा"], ["Sanjay", "संजय"], ["Kavita", "कविता"], ["Alok", "आलोक"], ["Meena", "मीना"], ["Deepak", "दीपक"], ["Rashmi", "रश्मि"]];
  const lastNames: [string, string][] = [["Sharma", "शर्मा"], ["Patidar", "पाटीदार"], ["Jain", "जैन"], ["Tiwari", "तिवारी"], ["Chouhan", "चौहान"], ["Solanki", "सोलंकी"]];
  const seededAt = new Date("2026-11-01T10:00:00+05:30");
  await db.insert(schema.members).values(
    Array.from({ length: 48 }, (_, i) => {
      const [fe, fh] = firstNames[i % firstNames.length];
      const [le, lh] = lastNames[i % lastNames.length];
      return {
        orgId: org.id,
        name: `${fe} ${le}`,
        nameHi: `${fh} ${lh}`,
        unit: `${String.fromCharCode(65 + (i % 6))}-${101 + i}`,
        sector: `Sector ${(i % 3) + 1}`,
        household: i % 4 === 0 ? "Spouse and 2 children" : null,
        // A few households without a mobile on file.
        phone: i % 11 === 5 ? null : `90000${String(10000 + i).padStart(5, "0")}`,
        showInDirectory: i % 7 !== 0,
        consentAt: seededAt,
        consentSource: "import" as const,
      };
    }),
  );

  const [issue] = await db
    .insert(schema.issues)
    .values({ orgId: org.id, title: "Treasure Ki Abhivyakti", year: 2027, editionLabel: "द्वितीय संस्करण", status: "in_progress" })
    .returning();

  const pageDefs: { templateKey: string; section?: string; status?: "draft" | "approved"; data: Record<string, unknown> }[] = [
    { templateKey: "cover", status: "approved", data: {} },
    { templateKey: "contents", status: "approved", data: {} },
    { templateKey: "team", status: "approved", data: { footerNote: "हर साथी का नाम लिख पाना संभव नहीं, लेकिन Team TFCA में हर साथी का योगदान ख़ास है।" } },
    { templateKey: "ads", data: { layout: "full", slots: [{ advertiser: "Sample Builders" }] } },
    {
      templateKey: "story",
      data: {
        title: "संघर्ष से सफलता तक... एक प्रेरणादायक सफ़र",
        personName: "नमूना निवासी 'बाबूजी'",
        personRole: "व्यवसायी, इंदौर, मध्य प्रदेश",
        leadQuote: "अपने लिए रास्ता बनाते-बनाते, दूसरों के लिए भी रोज़गार का रास्ता बनाना ही सच्ची सफलता है।",
        photoCaption: "अपने कार्यालय में",
        body: SAMPLE_STORY,
        qa: [
          { q: "आपकी यात्रा ने आपको सबसे बड़ी सीख क्या दी?", a: "परिस्थितियाँ चाहे जैसी हों, हौसला कभी मत छोड़ो।" },
          { q: "Treasure Fantasy residents के लिए आपका संदेश?", a: "मिल-जुलकर रहिए और इस कम्युनिटी की एकता बनाए रखिए।" },
        ],
      },
    },
    { templateKey: "ads", data: { layout: "halves", slots: [{ advertiser: "Sample Nutrition Centre" }, { advertiser: "Sample Brokers" }] } },
    {
      templateKey: "article",
      section: "Knowledge",
      data: {
        title: "ऋतु के अनुसार आहार",
        author: "आयुर्वेद टीम",
        body: "आयुर्वेद के अनुसार हर ऋतु में शरीर की ज़रूरतें बदलती हैं।\n\n## शीत ऋतु\n\nगरम और पौष्टिक भोजन लें।\n\n## ग्रीष्म ऋतु\n\nहल्का भोजन और पर्याप्त पानी लें।",
      },
    },
    { templateKey: "collage", section: "Community", data: { title: "गरबा महोत्सव", photos: Array.from({ length: 6 }, (_, i) => ({ caption: `फ़ोटो ${i + 1}` })) } },
    { templateKey: "ads", data: { layout: "quarters", slots: [{ advertiser: "Ad 1" }, { advertiser: "Ad 2" }, { advertiser: "Ad 3" }, { advertiser: "Ad 4" }] } },
    { templateKey: "directory", data: {} },
    { templateKey: "article", section: "TFCA 2027", data: { title: "आपकी रचनाएँ आमंत्रित हैं", body: "अगले अंक के लिए अपनी कहानियाँ, कविताएँ और तस्वीरें TFCA टीम को भेजें।" } },
    { templateKey: "ads", data: { layout: "full", slots: [{ advertiser: "Back cover sponsor" }] } },
  ];

  await db.insert(schema.pages).values(
    pageDefs.map((p, i) => ({
      orgId: org.id,
      issueId: issue.id,
      position: i,
      templateKey: p.templateKey,
      section: p.section ?? null,
      status: p.status ?? "draft",
      data: p.data,
    })),
  );

  const advs = await db
    .insert(schema.advertisers)
    .values([
      { orgId: org.id, businessName: "Sample Builders", contactName: "Owner", phone: "9000001001", category: "Builder" },
      { orgId: org.id, businessName: "Sample Nutrition Centre", contactName: "Coach", phone: "9000001002", category: "Health" },
      { orgId: org.id, businessName: "Sample Brokers", contactName: "Partner", phone: "9000001003", category: "Real estate" },
    ])
    .returning();
  await db.insert(schema.rateCard).values([
    { orgId: org.id, issueId: issue.id, slot: "back_cover", priceInr: 25000 },
    { orgId: org.id, issueId: issue.id, slot: "inside_front_cover", priceInr: 15000 },
    { orgId: org.id, issueId: issue.id, slot: "inside_back_cover", priceInr: 15000 },
    { orgId: org.id, issueId: issue.id, slot: "full", priceInr: 10000 },
    { orgId: org.id, issueId: issue.id, slot: "half", priceInr: 6000 },
    { orgId: org.id, issueId: issue.id, slot: "quarter", priceInr: 3500 },
  ]);
  await db.update(schema.issues).set({ adTargetInr: 50000 }).where(eq(schema.issues.id, issue.id));
  await db.insert(schema.adBookings).values([
    { orgId: org.id, issueId: issue.id, advertiserId: advs[0].id, slot: "full", priceInr: 10000, status: "confirmed" },
    { orgId: org.id, issueId: issue.id, advertiserId: advs[1].id, slot: "half", priceInr: 6000, status: "lead", followUpOn: "2026-01-15", notes: "Call after the festival" },
  ]);

  // Last year's edition (archived, no pages) so renewals have something to show.
  const [lastYear] = await db
    .insert(schema.issues)
    .values({ orgId: org.id, title: "Treasure Ki Abhivyakti", year: 2026, editionLabel: "प्रथम संस्करण", status: "published", archivedAt: new Date("2026-03-31T00:00:00Z") })
    .returning();
  await db.insert(schema.adBookings).values([
    { orgId: org.id, issueId: lastYear.id, advertiserId: advs[0].id, slot: "full", priceInr: 9000, status: "paid" },
    { orgId: org.id, issueId: lastYear.id, advertiserId: advs[2].id, slot: "quarter", priceInr: 3000, status: "paid" },
  ]);


  // Sample resident submissions (made-up names, no real resident data).
  const subs = [
    { title: "पहली होली ट्रेज़र में", authorName: "नमूना निवासी", unit: "A-101", category: "memory", language: "hi", source: "form" as const, originalBody: "हमारी पहली होली ट्रेज़र फैंटेसी में बहुत यादगार थी . सभी फैमिलीज ने मिलकर रंग खेले  और शाम को भजन संध्या हुई.", consent: true, status: "editing" as const },
    { title: "Monsoon Evenings", authorName: "Sample Resident", unit: "B-204", category: "article", language: "en", source: "email" as const, originalBody: "When the first rain arrives, the whole township smells of wet earth and chai.", consent: true, status: "shortlisted" as const },
    { title: "मेरा सपनों का घर", authorName: "नमूना बच्चा", unit: "C-12", category: "kids", language: "hi", source: "paper" as const, originalBody: "", consent: true, isMinor: true, parentName: "नमूना अभिभावक" },
    { title: "Cricket final 2026", authorName: "Sample Player", unit: "D-7", category: "photo", language: "both", source: "whatsapp" as const, originalBody: "Photo from the final match.", consent: true, status: "proofreading" as const },
    { title: "बधाई: बोर्ड परीक्षा में 95%", authorName: "नमूना परिवार", unit: "A-305", category: "milestone", language: "hi", source: "form" as const, originalBody: "हमारी बेटी ने बोर्ड परीक्षा में 95% अंक प्राप्त किए।", consent: false },
  ];
  await db.insert(schema.contentItems).values(
    subs.map((s, i) => ({ orgId: org.id, issueId: issue.id, number: i + 1, body: s.originalBody, originalTitle: s.title, ...s })),
  );

  console.log(`Seeded TFCA with issue ${issue.year} (${pageDefs.length} pages).`);
  console.log(`Admin login: mobile 9000000000, password ${adminPassword}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
