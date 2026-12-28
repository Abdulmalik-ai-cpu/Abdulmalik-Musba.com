import { describe, expect, it } from 'vitest';
import {
  buildPublicStorageUrl,
  formatDate,
  formatMonthYear,
  formatPeriod,
  slugify,
  sortTimeAware,
  truncateText,
} from '../src';

const base = {
  startDate: '2020-09-01',
  endDate: null,
  isCurrent: false,
  displayOrder: 0,
  visibility: 'PUBLIC' as const,
  isFeatured: false,
  evidenceUrl: null,
};

describe('formatPeriod', () => {
  it('renders an ongoing period as Present', () => {
    expect(formatPeriod({ startDate: '2020-09-01', endDate: null, isCurrent: true })).toBe(
      'Sep 2020 – Present',
    );
  });

  it('renders a closed period', () => {
    expect(formatPeriod({ startDate: '2020-09-01', endDate: '2023-06-30', isCurrent: false })).toBe(
      'Sep 2020 – Jun 2023',
    );
  });

  it('renders a single point in time once', () => {
    expect(formatPeriod({ startDate: '2023-06-30', endDate: '2023-06-30', isCurrent: false })).toBe(
      'Jun 2023',
    );
  });

  it('renders an empty string when no dates exist', () => {
    expect(formatPeriod({ startDate: null, endDate: null, isCurrent: false })).toBe('');
  });

  it('formats month and year in UTC', () => {
    expect(formatMonthYear('2024-01-01')).toBe('Jan 2024');
  });
});

describe('sortTimeAware', () => {
  it('orders featured first, then display order, then most recent start', () => {
    const sorted = sortTimeAware([
      { ...base, startDate: '2019-01-01', displayOrder: 0 },
      { ...base, startDate: '2021-01-01', displayOrder: 2 },
      { ...base, startDate: '2018-01-01', isFeatured: true },
      { ...base, startDate: '2022-01-01', displayOrder: 1 },
    ]);

    expect(sorted.map((record) => record.startDate)).toEqual([
      '2018-01-01',
      '2019-01-01',
      '2022-01-01',
      '2021-01-01',
    ]);
  });

  it('does not mutate the input array', () => {
    const records = [{ ...base, startDate: '2019-01-01' }];
    sortTimeAware(records);
    expect(records).toEqual([{ ...base, startDate: '2019-01-01' }]);
  });
});

describe('text helpers', () => {
  it('builds stable slugs', () => {
    expect(slugify('Deep Learning for Arabic NLP')).toBe('deep-learning-for-arabic-nlp');
    expect(slugify('  Café — Étude  ')).toBe('cafe-etude');
  });

  it('refuses to build an empty slug', () => {
    expect(() => slugify('!!!')).toThrow();
  });

  it('truncates without breaking the limit', () => {
    expect(truncateText('abcdef', 4)).toBe('abc…');
    expect(truncateText('abc', 4)).toBe('abc');
  });
});

describe('buildPublicStorageUrl', () => {
  it('encodes each path segment', () => {
    expect(
      buildPublicStorageUrl('https://example.supabase.co/storage/v1', 'media', 'a b/c.png'),
    ).toBe('https://example.supabase.co/storage/v1/object/public/media/a%20b/c.png');
  });

  it('tolerates a trailing slash in the base URL', () => {
    expect(buildPublicStorageUrl('https://example.test/storage/v1/', 'media', 'x.png')).toBe(
      'https://example.test/storage/v1/object/public/media/x.png',
    );
  });
});

describe('formatDate', () => {
  it('renders a timestamp as a readable day, month and year', () => {
    expect(formatDate('2024-05-02T10:00:00.000Z')).toBe('2 May 2024');
    expect(formatDate('2024-05-02')).toBe('2 May 2024');
  });

  it('returns unparseable input untouched', () => {
    expect(formatDate('not-a-date')).toBe('not-a-date');
  });
});
