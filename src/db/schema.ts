/**
 * Data model. Every table carries `orgId` so one deployment can serve many
 * townships (TFCA is the first organisation). All queries go through
 * `src/db/scope.ts`, which always filters by the current organisation.
 */
import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  jsonb,
  boolean,
  pgEnum,
  uniqueIndex,
  index,
  date,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import type { BrandKit } from "@/lib/brand";
import type { Signoff, StyleRule } from "@/lib/editorial";

export type BillingDetails = {
  address?: string;
  phone?: string;
  email?: string;
  gstin?: string;
  upiId?: string;
  bankDetails?: string;
  /** Invoice numbers look like `${prefix}/${year}/001`. Defaults to the short name. */
  invoicePrefix?: string;
};
import type { Box } from "@/templates/types";

export const roleEnum = pgEnum("role", [
  "admin",
  "chief_editor",
  "editor",
  "proofreader",
  "designer",
  "ad_manager",
  "viewer",
]);

export const issueStatusEnum = pgEnum("issue_status", [
  "planning",
  "in_progress",
  "final",
  "published",
]);

export const pageStatusEnum = pgEnum("page_status", [
  "empty",
  "draft",
  "proofreading",
  "approved",
  "locked",
]);

export const pageModeEnum = pgEnum("page_mode", ["template", "free"]);

export const contentStatusEnum = pgEnum("content_status", [
  "received",
  "shortlisted",
  "editing",
  "proofreading",
  "approved",
  "placed",
  "rejected",
]);

export const bookingStatusEnum = pgEnum("booking_status", [
  "lead",
  "contacted",
  "confirmed",
  "artwork_received",
  "artwork_approved",
  "paid",
  "cancelled",
]);

export const adSlotEnum = pgEnum("ad_slot", [
  "back_cover",
  "inside_front_cover",
  "inside_back_cover",
  "full",
  "half",
  "quarter",
]);

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  shortName: text("short_name").notNull(),
  brand: jsonb("brand").$type<BrandKit>().notNull(),
  /** Shown on invoices and receipts. */
  billing: jsonb("billing").$type<BillingDetails>().notNull().default({}),
  /** Township spelling and punctuation rules used on the Editorial desk. */
  houseStyle: jsonb("house_style").$type<StyleRule[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Team members who log in (the core team). Residents are in `members`. */
export const teamUsers = pgTable(
  "team_users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    role: roleEnum("role").notNull().default("editor"),
    creditTitle: text("credit_title"),
    creditQuote: text("credit_quote"),
    photoUrl: text("photo_url"),
    /** scrypt hash; null = cannot log in yet (credits-only entry). */
    passwordHash: text("password_hash"),
    mustChangePassword: boolean("must_change_password").notNull().default(true),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("team_users_org_phone").on(t.orgId, t.phone)],
);

/** Login sessions. Only a SHA-256 of the cookie token is stored. */
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id").notNull().references(() => teamUsers.id, { onDelete: "cascade" }),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sessions_user").on(t.userId)],
);

/** Residents: feeds the telephone directory and resident profiles. */
export const members = pgTable(
  "members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    unit: text("unit"),
    phone: text("phone"),
    profession: text("profession"),
    /** Name as it should print in Devanagari; typed by the resident or the team. */
    nameHi: text("name_hi"),
    /** Sector, block or tower, for filtering. */
    sector: text("sector"),
    /** Other people in the household, e.g. "Sarita, Rohit". */
    household: text("household"),
    email: text("email"),
    /** Kept for the association's records; never printed. */
    emergencyName: text("emergency_name"),
    emergencyPhone: text("emergency_phone"),
    /** Print consent: the resident agreed to appear in the printed directory. */
    showInDirectory: boolean("show_in_directory").notNull().default(true),
    consentAt: timestamp("consent_at", { withTimezone: true }),
    consentSource: text("consent_source").$type<"team" | "self" | "import">(),
    notes: text("notes"),
    /** Self-update link the resident opens without logging in (/update/<token>). */
    updateToken: text("update_token"),
    updateTokenExpiresAt: timestamp("update_token_expires_at", { withTimezone: true }),
    selfUpdatedAt: timestamp("self_updated_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("members_org").on(t.orgId), uniqueIndex("members_update_token").on(t.updateToken)],
);

export const issues = pgTable(
  "issues",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    year: integer("year").notNull(),
    editionLabel: text("edition_label"),
    status: issueStatusEnum("status").notNull().default("planning"),
    trimWidthMm: integer("trim_width_mm").notNull().default(210),
    trimHeightMm: integer("trim_height_mm").notNull().default(297),
    bleedMm: integer("bleed_mm").notNull().default(3),
    /** Archived issues are read-only and hidden from the main list. */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /** In the trash; removed for good 30 days after this. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    /** Frozen after printing; the PDF sent to the printer is kept. */
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    lockedById: uuid("locked_by_id").references(() => teamUsers.id, { onDelete: "set null" }),
    /** File name of the kept print PDF inside DATA_DIR/<org>/printed. */
    printedPdf: text("printed_pdf"),
    /** Advertising revenue the team is aiming for, in rupees. */
    adTargetInr: integer("ad_target_inr"),
    /** Unlisted web-reader link (/read/<token>); null until the issue is published online. */
    readerToken: text("reader_token").unique(),
    readerPublishedAt: timestamp("reader_published_at", { withTimezone: true }),
    /** The telephone directory has residents' mobiles, so it stays out of the web reader unless the team opts in. */
    readerIncludeDirectory: boolean("reader_include_directory").notNull().default(false),
    readerViews: integer("reader_views").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("issues_org").on(t.orgId)],
);

export const pages = pgTable(
  "pages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id").notNull().references(() => issues.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    templateKey: text("template_key").notNull(),
    section: text("section"),
    mode: pageModeEnum("mode").notNull().default("template"),
    /** Field values for template mode (shape defined per template). */
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    /** Positioned boxes for free mode (snapshot of the template when unlocked). */
    boxes: jsonb("boxes").$type<Box[]>(),
    status: pageStatusEnum("status").notNull().default("draft"),
    /** The custom template this page was last laid out from, if any. */
    customTemplateId: uuid("custom_template_id").references((): AnyPgColumn => customTemplates.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("pages_issue").on(t.issueId, t.position)],
);

/**
 * A township's own page designs. A "preset" is a built-in template with
 * saved field values; a "layout" is a free-mode design whose boxes can be
 * marked as content slots. Pages copy a template when it is applied, so
 * editing or deleting a template never changes printed pages.
 */
export const customTemplates = pgTable(
  "custom_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    section: text("section"),
    kind: text("kind").$type<"preset" | "layout">().notNull(),
    /** Built-in template it starts from (its frame, and its fields for presets). */
    baseKey: text("base_key").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    boxes: jsonb("boxes").$type<Box[]>().notNull().default([]),
    /** Layouts: draw over the base template's design, or on a blank page with the frame. */
    freeBase: text("free_base").$type<"template" | "blank">().notNull().default("blank"),
    createdById: uuid("created_by_id").references(() => teamUsers.id, { onDelete: "set null" }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("custom_templates_org").on(t.orgId)],
);

export const submissionSourceEnum = pgEnum("submission_source", ["form", "whatsapp", "paper", "email", "docx"]);

/**
 * Resident submissions: stories, poems, articles, drawings, photos and
 * milestones. `originalBody` is kept exactly as received; `body` is the
 * edited version.
 */
export const contentItems = pgTable(
  "content_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id").references(() => issues.id, { onDelete: "set null" }),
    /** Short running number per township, shown as #042. */
    number: integer("number").notNull().default(0),
    title: text("title").notNull(),
    /** Title exactly as received; `title` is the edited one. */
    originalTitle: text("original_title"),
    authorName: text("author_name"),
    unit: text("unit"),
    phone: text("phone"),
    email: text("email"),
    category: text("category").notNull().default("article"),
    language: text("language").notNull().default("hi"),
    source: submissionSourceEnum("source").notNull().default("form"),
    originalBody: text("original_body").notNull().default(""),
    body: text("body").notNull().default(""),
    status: contentStatusEnum("status").notNull().default("received"),
    /** Print and digital consent, given by the resident (or a parent for under-18s). */
    consent: boolean("consent").notNull().default(false),
    isMinor: boolean("is_minor").notNull().default(false),
    parentName: text("parent_name"),
    /** Why it was set aside, e.g. "keep for 2028". */
    note: text("note"),
    assigneeId: uuid("assignee_id").references(() => teamUsers.id, { onDelete: "set null" }),
    pageId: uuid("page_id").references(() => pages.id, { onDelete: "set null" }),
    /** Second reader, usually the proofreader. */
    reviewerId: uuid("reviewer_id").references(() => teamUsers.id, { onDelete: "set null" }),
    /** Page the editor is fitting the text to, for the word budget. */
    targetPageId: uuid("target_page_id").references(() => pages.id, { onDelete: "set null" }),
    /** Editorial sign-off checklist: who ticked each item and when. */
    signoff: jsonb("signoff").$type<Signoff>().notNull().default({}),
    approvedById: uuid("approved_by_id").references(() => teamUsers.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("content_org").on(t.orgId)],
);

/** Editorial notes on a submission, shown on the Editorial desk. */
export const contentNotes = pgTable(
  "content_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    contentId: uuid("content_id").notNull().references(() => contentItems.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").references(() => teamUsers.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("content_notes_content").on(t.contentId)],
);

/** Photos and drawings attached to a submission. */
export const submissionAssets = pgTable(
  "submission_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    contentId: uuid("content_id").notNull().references(() => contentItems.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    fileName: text("file_name").notNull(),
    widthPx: integer("width_px"),
    heightPx: integer("height_px"),
    bytes: integer("bytes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("submission_assets_content").on(t.contentId)],
);

export const mediaAssets = pgTable(
  "media_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    fileName: text("file_name").notNull(),
    widthPx: integer("width_px"),
    heightPx: integer("height_px"),
    tags: text("tags").array().notNull().default([]),
    caption: text("caption"),
    /** Photographer or source, printed as the photo credit. */
    credit: text("credit"),
    uploadedById: uuid("uploaded_by_id").references(() => teamUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("media_org").on(t.orgId)],
);

/**
 * Who changed what, and when. Rows with a `snapshot` can be restored: the
 * snapshot is the record as it was before the change.
 */
export const activity = pgTable(
  "activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id").references(() => issues.id, { onDelete: "set null" }),
    userId: uuid("user_id").references(() => teamUsers.id, { onDelete: "set null" }),
    /** Kept so the log still reads well after someone leaves the team. */
    userName: text("user_name").notNull(),
    kind: text("kind").notNull(),
    summary: text("summary").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id"),
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>(),
    restoredAt: timestamp("restored_at", { withTimezone: true }),
    restoredByName: text("restored_by_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("activity_org_time").on(t.orgId, t.createdAt), index("activity_entity").on(t.entityId)],
);

export const advertisers = pgTable(
  "advertisers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    businessName: text("business_name").notNull(),
    contactName: text("contact_name"),
    phone: text("phone"),
    category: text("category"),
    address: text("address"),
    gstin: text("gstin"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("advertisers_org").on(t.orgId)],
);

export const rateCard = pgTable(
  "rate_card",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id").notNull().references(() => issues.id, { onDelete: "cascade" }),
    slot: adSlotEnum("slot").notNull(),
    priceInr: integer("price_inr").notNull(),
  },
  (t) => [uniqueIndex("rate_card_issue_slot").on(t.issueId, t.slot)],
);

export const adBookings = pgTable(
  "ad_bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id").notNull().references(() => issues.id, { onDelete: "cascade" }),
    advertiserId: uuid("advertiser_id").notNull().references(() => advertisers.id, { onDelete: "cascade" }),
    slot: adSlotEnum("slot").notNull(),
    priceInr: integer("price_inr").notNull(),
    status: bookingStatusEnum("status").notNull().default("lead"),
    artworkUrl: text("artwork_url"),
    artworkWidthPx: integer("artwork_width_px"),
    artworkHeightPx: integer("artwork_height_px"),
    pageId: uuid("page_id").references(() => pages.id, { onDelete: "set null" }),
    /** Next follow-up with the advertiser, and a short note on where things stand. */
    followUpOn: date("follow_up_on"),
    notes: text("notes"),
    /** Proof approval link: the advertiser opens /proof/<token> without logging in. */
    proofToken: text("proof_token"),
    proofSentAt: timestamp("proof_sent_at", { withTimezone: true }),
    proofExpiresAt: timestamp("proof_expires_at", { withTimezone: true }),
    proofDecision: text("proof_decision").$type<"approved" | "changes">(),
    proofDecidedAt: timestamp("proof_decided_at", { withTimezone: true }),
    proofByName: text("proof_by_name"),
    proofComment: text("proof_comment"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("bookings_issue").on(t.issueId), uniqueIndex("bookings_proof_token").on(t.proofToken)],
);

/** Invoices are issued in the portal; payment itself happens offline and is recorded here. */
export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    bookingId: uuid("booking_id").notNull().references(() => adBookings.id, { onDelete: "cascade" }),
    number: text("number").notNull(),
    amountInr: integer("amount_inr").notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    paymentMethod: text("payment_method"),
    paymentRef: text("payment_ref"),
    notes: text("notes"),
  },
  (t) => [uniqueIndex("invoices_org_number").on(t.orgId, t.number)],
);

/** One planned or actual cost (or income) line in an issue's budget. */
export const budgetLines = pgTable(
  "budget_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id").notNull().references(() => issues.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"expense" | "income">().notNull(),
    category: text("category").notNull(),
    description: text("description").notNull().default(""),
    vendor: text("vendor"),
    plannedInr: integer("planned_inr").notNull().default(0),
    actualInr: integer("actual_inr"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    paymentMethod: text("payment_method"),
    paymentRef: text("payment_ref"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("budget_lines_issue").on(t.issueId)],
);

export type PrintSpecs = { coverPaper?: string; innerPaper?: string; finish?: string; binding?: string; colour?: string; size?: string };

/** A job with a printing press: quote, specs, the steps to delivery, and the final bill. */
export const printOrders = pgTable(
  "print_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id").notNull().references(() => issues.id, { onDelete: "cascade" }),
    printer: text("printer").notNull(),
    contactName: text("contact_name"),
    phone: text("phone"),
    copies: integer("copies").notNull().default(0),
    specs: jsonb("specs").$type<PrintSpecs>().notNull().default({}),
    quoteInr: integer("quote_inr"),
    finalInr: integer("final_inr"),
    status: text("status").notNull().default("quote_requested"),
    /** When each step happened, keyed by status. */
    steps: jsonb("steps").$type<Record<string, string>>().notNull().default({}),
    dueOn: date("due_on"),
    deliveredCopies: integer("delivered_copies"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("print_orders_issue").on(t.issueId)],
);

/** Dates the team works to for one issue: when entries close, when the printer gets the files, and so on. */
export const deadlines = pgTable(
  "deadlines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id").notNull().references(() => issues.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    /** A known step ("submissions" closes the public form) or "custom". */
    kind: text("kind").notNull().default("custom"),
    dueOn: date("due_on").notNull(),
    ownerId: uuid("owner_id").references(() => teamUsers.id, { onDelete: "set null" }),
    notes: text("notes"),
    doneAt: timestamp("done_at", { withTimezone: true }),
    doneByName: text("done_by_name"),
    remindedAt: timestamp("reminded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("deadlines_issue").on(t.issueId)],
);

/** A saved page plan that new issues can start from (see src/lib/issue-plans.ts). */
export const issueTemplates = pgTable(
  "issue_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    pages: jsonb("pages").$type<{ templateKey: string; section: string | null; data: Record<string, unknown> }[]>().notNull(),
    sourceIssueId: uuid("source_issue_id").references((): AnyPgColumn => issues.id, { onDelete: "set null" }),
    createdById: uuid("created_by_id").references(() => teamUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("issue_templates_org").on(t.orgId)],
);
