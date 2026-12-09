/** Deadlines: the usual schedule and how a date reads. Safe for client components. */

export const DEADLINE_KINDS = {
  submissions: "Entries close",
  editing: "Editing done",
  ads: "Ad artwork in",
  proofs: "Proofs approved",
  printer: "Files to the printer",
  delivery: "Copies delivered",
  custom: "Other",
} as const;
export type DeadlineKind = keyof typeof DEADLINE_KINDS;

/** Typical township schedule, counted back from the delivery date. */
export const USUAL_SCHEDULE: { kind: DeadlineKind; title: string; daysBefore: number; owner?: "chief_editor" | "ad_manager" | "admin" }[] = [
  { kind: "submissions", title: "Entries close (public form stops taking entries)", daysBefore: 45, owner: "chief_editor" },
  { kind: "ads", title: "All ad artwork received", daysBefore: 30, owner: "ad_manager" },
  { kind: "editing", title: "Editing and sign-off done", daysBefore: 25, owner: "chief_editor" },
  { kind: "proofs", title: "Ad proofs approved, pages approved", daysBefore: 18, owner: "chief_editor" },
  { kind: "printer", title: "Print PDF and job sheet to the printer", daysBefore: 12, owner: "admin" },
  { kind: "delivery", title: "Copies delivered to the township", daysBefore: 0, owner: "admin" },
];

/** Today's date in India as YYYY-MM-DD. */
export const todayIST = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400_000);

/** "Overdue by 3 days", "Due today", "In 5 days". */
export function dueLabel(dueOn: string, today: string, done: boolean) {
  if (done) return { text: "Done", tone: "done" as const };
  const n = daysBetween(today, dueOn);
  if (n < 0) return { text: `Overdue by ${-n} day${n === -1 ? "" : "s"}`, tone: "overdue" as const };
  if (n === 0) return { text: "Due today", tone: "soon" as const };
  if (n <= 7) return { text: `In ${n} day${n === 1 ? "" : "s"}`, tone: "soon" as const };
  return { text: `In ${n} days`, tone: "later" as const };
}

export const prettyDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
