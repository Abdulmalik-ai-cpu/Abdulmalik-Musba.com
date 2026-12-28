import type { TimeAwareFields } from '@portfolio/domain';

const monthYearFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Formats an ISO date (YYYY-MM-DD) as "Mar 2024"; UTC keeps output stable across servers. */
export function formatMonthYear(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return monthYearFormatter.format(date);
}

const dayMonthYearFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Formats a timestamp or ISO date as "1 Feb 2025" for publication dates. */
export function formatDate(value: string): string {
  const isoDate = value.slice(0, 10);
  const date = new Date(`${isoDate}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? isoDate : dayMonthYearFormatter.format(date);
}

/**
 * Renders a §7 period for the public website: "Mar 2024 – Present", "Mar 2024 – Aug 2025",
 * or "Aug 2025" for a single point in time.
 */
export function formatPeriod(
  record: Pick<TimeAwareFields, 'startDate' | 'endDate' | 'isCurrent'>,
  options: { presentLabel?: string } = {},
): string {
  const presentLabel = options.presentLabel ?? 'Present';

  if (record.startDate === null && record.endDate === null) return '';
  if (record.startDate === null)
    return record.endDate ? `Until ${formatMonthYear(record.endDate)}` : '';

  const start = formatMonthYear(record.startDate);
  if (record.isCurrent) return `${start} – ${presentLabel}`;
  if (record.endDate === null) return start;
  if (record.endDate === record.startDate) return start;

  return `${start} – ${formatMonthYear(record.endDate)}`;
}

/**
 * Public ordering: featured records first, then manual display order, then most recent start.
 * Never mutates the input.
 */
export function sortTimeAware<T extends TimeAwareFields>(records: readonly T[]): T[] {
  return [...records].sort((a, b) => {
    if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
    if (a.displayOrder !== b.displayOrder) return a.displayOrder - b.displayOrder;
    const aStart = a.startDate ?? '';
    const bStart = b.startDate ?? '';
    return bStart.localeCompare(aStart);
  });
}
