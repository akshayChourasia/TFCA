export const SLOT_LABELS = {
  back_cover: "Back cover",
  inside_front_cover: "Inside front cover",
  inside_back_cover: "Inside back cover",
  full: "Full page",
  half: "Half page",
  quarter: "Quarter page",
} as const;

export type Slot = keyof typeof SLOT_LABELS;
export const SLOTS = Object.keys(SLOT_LABELS) as Slot[];

export const BOOKING_STATUS_LABELS = {
  lead: "Lead",
  contacted: "Contacted",
  confirmed: "Confirmed",
  artwork_received: "Artwork received",
  artwork_approved: "Artwork approved",
  paid: "Paid",
  cancelled: "Cancelled",
} as const;

export type BookingStatus = keyof typeof BOOKING_STATUS_LABELS;

export const PAYMENT_METHODS = ["Cash", "UPI", "Cheque", "Bank transfer"] as const;

export const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

/** Indian-style amount in words, for invoices ("Five Thousand Rupees Only"). */
export function inrInWords(n: number): string {
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (x: number) => (x < 20 ? ones[x] : `${tens[Math.floor(x / 10)]}${x % 10 ? " " + ones[x % 10] : ""}`);
  const three = (x: number) => (x >= 100 ? `${ones[Math.floor(x / 100)]} Hundred${x % 100 ? " " + two(x % 100) : ""}` : two(x));
  if (n === 0) return "Zero Rupees Only";
  const parts: string[] = [];
  const crore = Math.floor(n / 1e7);
  const lakh = Math.floor((n % 1e7) / 1e5);
  const thousand = Math.floor((n % 1e5) / 1e3);
  const rest = n % 1e3;
  if (crore) parts.push(`${two(crore)} Crore`);
  if (lakh) parts.push(`${two(lakh)} Lakh`);
  if (thousand) parts.push(`${two(thousand)} Thousand`);
  if (rest) parts.push(three(rest));
  return `${parts.join(" ")} Rupees Only`;
}

/**
 * Roughly how big each ad prints, in mm (full pages include the 3 mm bleed).
 * Used to check artwork resolution.
 */
export const AD_SLOT_MM: Record<Slot, { w: number; h: number }> = {
  back_cover: { w: 216, h: 303 },
  inside_front_cover: { w: 216, h: 303 },
  inside_back_cover: { w: 216, h: 303 },
  full: { w: 216, h: 303 },
  half: { w: 182, h: 128 },
  quarter: { w: 88, h: 128 },
};

/** Print resolution of artwork in its slot (dots per inch across the width). */
export const artworkDpi = (slot: Slot, widthPx: number | null) => (widthPx ? Math.round(widthPx / (AD_SLOT_MM[slot].w / 25.4)) : null);

/** Premium slots sold once per issue. */
export const PREMIUM_SLOTS: Slot[] = ["back_cover", "inside_front_cover", "inside_back_cover"];

export const PIPELINE = [
  { key: "lead", label: "Leads", help: "Asked about an ad, or we reached out" },
  { key: "reserved", label: "Slot reserved", help: "Confirmed, waiting for artwork" },
  { key: "artwork", label: "Artwork & checks", help: "Artwork in; check it and send a proof" },
  { key: "proof", label: "Proof sent", help: "Waiting for the advertiser to approve, or approved and unpaid" },
  { key: "paid", label: "Paid & ready", help: "Approved and paid" },
] as const;
export type PipelineStage = (typeof PIPELINE)[number]["key"];

type StageInput = { status: BookingStatus; proofSentAt: Date | null; proofDecision: string | null };

/** Which pipeline column a booking sits in. Cancelled bookings are in none. */
export function bookingStage(b: StageInput): PipelineStage | null {
  switch (b.status) {
    case "lead":
    case "contacted":
      return "lead";
    case "confirmed":
      return "reserved";
    case "artwork_received":
      return b.proofSentAt && b.proofDecision !== "changes" ? "proof" : "artwork";
    case "artwork_approved":
      return "proof";
    case "paid":
      return "paid";
    default:
      return null;
  }
}
