import { describe, expect, it } from 'vitest';
import { isActiveOn, isOpenEnded, validateTimePeriod } from '../src';

describe('time-aware invariants (§7)', () => {
  it('treats a record without an end date as open-ended', () => {
    expect(isOpenEnded({ endDate: null })).toBe(true);
    expect(isOpenEnded({ endDate: '2024-01-01' })).toBe(false);
  });

  it('reports whether a period covers a date, inclusive on both ends', () => {
    const record = { startDate: '2020-09-01', endDate: '2023-06-30' };

    expect(isActiveOn(record, '2019-12-31')).toBe(false);
    expect(isActiveOn(record, '2020-09-01')).toBe(true);
    expect(isActiveOn(record, '2023-06-30')).toBe(true);
    expect(isActiveOn(record, '2023-07-01')).toBe(false);
  });

  it('accepts a consistent completed period', () => {
    expect(
      validateTimePeriod({
        startDate: '2020-09-01',
        endDate: '2023-06-30',
        isCurrent: false,
        status: 'COMPLETED',
      }),
    ).toEqual({ valid: true, errors: [] });
  });

  it('accepts an ongoing record without an end date', () => {
    expect(
      validateTimePeriod({
        startDate: '2024-01-01',
        endDate: null,
        isCurrent: true,
        status: 'ONGOING',
      }).valid,
    ).toBe(true);
  });

  it('rejects an end before the start', () => {
    const result = validateTimePeriod({
      startDate: '2023-06-30',
      endDate: '2020-09-01',
      isCurrent: false,
      status: 'COMPLETED',
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain('endDate must not be before startDate');
  });

  it('rejects a current record that carries an end date', () => {
    const result = validateTimePeriod({
      startDate: '2024-01-01',
      endDate: '2024-12-31',
      isCurrent: true,
      status: 'ONGOING',
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain('a current record must not have an endDate');
  });

  it('rejects contradictory isCurrent and status', () => {
    const result = validateTimePeriod({
      startDate: '2024-01-01',
      endDate: null,
      isCurrent: true,
      status: 'COMPLETED',
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain("isCurrent must match status 'ONGOING'");
  });
});
