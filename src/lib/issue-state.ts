/** Issue lifecycle: production status plus archive, trash and lock flags. */
export type IssueStatus = "planning" | "in_progress" | "final" | "published";

export const ISSUE_STATUS_LABELS: Record<IssueStatus, string> = {
  planning: "Planning",
  in_progress: "In production",
  final: "At printer",
  published: "Published",
};

export const ISSUE_STATUSES = Object.keys(ISSUE_STATUS_LABELS) as IssueStatus[];

export const TRASH_DAYS = 30;

type Flags = { archivedAt: Date | null; deletedAt: Date | null; lockedAt: Date | null };

/** Why an issue's pages can't be changed right now, or null when they can. */
export function readOnlyReason(issue: Flags): string | null {
  if (issue.deletedAt) return "This issue is in the trash. Restore it to make changes.";
  if (issue.lockedAt) return "This issue is locked after printing. Unlock it to make changes.";
  if (issue.archivedAt) return "This issue is archived. Move it back to active issues to make changes.";
  return null;
}

export function assertEditable(issue: Flags) {
  const reason = readOnlyReason(issue);
  if (reason) throw new Error(reason);
}

/** Days left before a trashed issue is removed for good. */
export function trashDaysLeft(deletedAt: Date, now = new Date()) {
  const left = TRASH_DAYS - Math.floor((now.getTime() - deletedAt.getTime()) / 86_400_000);
  return Math.max(0, left);
}
