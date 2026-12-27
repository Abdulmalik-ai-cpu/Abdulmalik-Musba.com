import type { RecordStatus, Visibility } from './enums';

/**
 * The §7 time-aware contract. Every durable portfolio record carries this shape so the
 * website keeps working when the owner graduates, changes employer or starts new research.
 */
export interface TimeAwareFields {
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
  displayOrder: number;
  visibility: Visibility;
  isFeatured: boolean;
  evidenceUrl: string | null;
}

export type IsoDate = string;

export function isOpenEnded(record: Pick<TimeAwareFields, 'endDate'>): boolean {
  return record.endDate === null;
}

/** True when the record's period covers `date` (inclusive, ISO YYYY-MM-DD comparison). */
export function isActiveOn(
  record: Pick<TimeAwareFields, 'startDate' | 'endDate'>,
  date: IsoDate,
): boolean {
  const startsBefore = record.startDate === null || record.startDate <= date;
  const endsAfter = record.endDate === null || record.endDate >= date;
  return startsBefore && endsAfter;
}

/**
 * Validates the invariants mirrored by the database checks. Callers use it before writes so
 * the user sees a field-level error instead of a constraint violation (§28, §103).
 */
export interface PeriodValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateTimePeriod(input: {
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
  status: RecordStatus;
}): PeriodValidationResult {
  const errors: string[] = [];

  if (input.startDate !== null && input.endDate !== null && input.endDate < input.startDate) {
    errors.push('endDate must not be before startDate');
  }
  if (input.isCurrent && input.endDate !== null) {
    errors.push('a current record must not have an endDate');
  }
  if (input.isCurrent !== (input.status === 'ONGOING')) {
    errors.push("isCurrent must match status 'ONGOING'");
  }

  return { valid: errors.length === 0, errors };
}
