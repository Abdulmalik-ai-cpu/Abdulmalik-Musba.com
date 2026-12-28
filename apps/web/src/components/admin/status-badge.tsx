const LABELS: Record<string, string> = {
  PUBLISHED: 'Published',
  DRAFT: 'Draft',
  IN_REVIEW: 'In review',
  SCHEDULED: 'Scheduled',
  UNPUBLISHED: 'Unpublished',
  ARCHIVED: 'Archived',
};

export function StatusBadge({ state }: { state: string }) {
  const key = state.toLowerCase();
  return <span className={`badge badge--${key}`}>{LABELS[state] ?? state}</span>;
}
