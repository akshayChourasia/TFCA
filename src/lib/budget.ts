/** Budget and print-order labels and sums. Safe to import in client components. */

export const EXPENSE_CATEGORIES = ["Printing", "Design", "Photography", "Typing & proofreading", "Distribution", "Launch event", "Stationery & courier", "Other"] as const;
export const INCOME_CATEGORIES = ["Sponsorship", "Association fund", "Donations", "Copy sales", "Other"] as const;

/** Lines most issues need, added with one click (amounts left for the team to fill in). */
export const USUAL_EXPENSES: { category: string; description: string }[] = [
  { category: "Design", description: "Cover and page design" },
  { category: "Photography", description: "Event and resident photos" },
  { category: "Typing & proofreading", description: "Typing handwritten entries" },
  { category: "Distribution", description: "Delivery to every flat" },
  { category: "Launch event", description: "Magazine launch" },
];

export const PRINT_STEPS = [
  { key: "quote_requested", label: "Quote asked" },
  { key: "quote_received", label: "Quote received" },
  { key: "approved", label: "Order placed" },
  { key: "files_sent", label: "Print files sent" },
  { key: "proof_received", label: "Printer's proof in" },
  { key: "proof_approved", label: "Proof approved" },
  { key: "printing", label: "On the press" },
  { key: "delivered", label: "Delivered" },
] as const;
export type PrintStep = (typeof PRINT_STEPS)[number]["key"];

export const stepIndex = (s: string) => PRINT_STEPS.findIndex((x) => x.key === s);
export const nextStep = (s: string) => PRINT_STEPS[stepIndex(s) + 1]?.key ?? null;
export const stepLabel = (s: string) => PRINT_STEPS.find((x) => x.key === s)?.label ?? s;

type Line = { kind: "expense" | "income"; plannedInr: number; actualInr: number | null; paidAt: Date | string | null };
type Order = { status: string; quoteInr: number | null; finalInr: number | null; paidAt: Date | string | null; copies: number };

/**
 * Totals for the budget. Print orders count as printing costs: the final
 * bill once known, otherwise the quote. Advertising income comes from
 * bookings (booked) and paid invoices (collected).
 */
export function budgetSummary(lines: Line[], orders: Order[], ads: { booked: number; collected: number }) {
  const live = orders.filter((o) => o.status !== "cancelled");
  const exp = lines.filter((l) => l.kind === "expense");
  const inc = lines.filter((l) => l.kind === "income");
  const plannedCost = exp.reduce((n, l) => n + l.plannedInr, 0) + live.reduce((n, o) => n + (o.quoteInr ?? o.finalInr ?? 0), 0);
  const expectedCost = exp.reduce((n, l) => n + (l.actualInr ?? l.plannedInr), 0) + live.reduce((n, o) => n + (o.finalInr ?? o.quoteInr ?? 0), 0);
  const paidCost = exp.filter((l) => l.paidAt).reduce((n, l) => n + (l.actualInr ?? l.plannedInr), 0) + live.filter((o) => o.paidAt).reduce((n, o) => n + (o.finalInr ?? o.quoteInr ?? 0), 0);
  const otherExpected = inc.reduce((n, l) => n + (l.actualInr ?? l.plannedInr), 0);
  const otherReceived = inc.filter((l) => l.paidAt).reduce((n, l) => n + (l.actualInr ?? l.plannedInr), 0);
  const expectedIncome = ads.booked + otherExpected;
  const received = ads.collected + otherReceived;
  const copies = live.reduce((n, o) => n + o.copies, 0);
  return {
    plannedCost,
    expectedCost,
    paidCost,
    expectedIncome,
    received,
    /** Positive: money left over once everything is paid and collected. */
    expectedBalance: expectedIncome - expectedCost,
    /** Cash in hand now: received minus paid. */
    cashBalance: received - paidCost,
    copies,
    costPerCopy: copies ? Math.round(expectedCost / copies) : null,
  };
}
