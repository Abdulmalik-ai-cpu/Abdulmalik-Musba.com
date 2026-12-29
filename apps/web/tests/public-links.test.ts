import { describe, expect, it } from 'vitest';
import {
  searchHitHref,
  searchHref,
  sectionForEntityType,
  termSearchHref,
} from '@/lib/public-links';

describe('search result links (§17, §50)', () => {
  it('links types with a detail page straight to the record', () => {
    expect(searchHitHref({ entityType: 'PROJECT', slug: 'graph-search' })).toBe(
      '/projects/graph-search',
    );
    expect(searchHitHref({ entityType: 'RESEARCH_PROJECT', slug: 'retrieval' })).toBe(
      '/research/retrieval',
    );
    expect(searchHitHref({ entityType: 'ARTICLE', slug: 'on-search' })).toBe('/writing/on-search');
    expect(searchHitHref({ entityType: 'PUBLICATION', slug: 'a-paper' })).toBe(
      '/publications/a-paper',
    );
    expect(searchHitHref({ entityType: 'PAGE', slug: 'colophon' })).toBe('/pages/colophon');
  });

  it('links types without a detail page to the section that lists them', () => {
    expect(searchHitHref({ entityType: 'SKILL', slug: 'postgres' })).toBe('/skills');
    expect(searchHitHref({ entityType: 'ACHIEVEMENT', slug: 'award' })).toBe('/achievements');
  });

  it('maps every entity type to the section switch that governs it', () => {
    expect(sectionForEntityType('ARTICLE')).toBe('ARTICLES');
    expect(sectionForEntityType('RESEARCH_PROJECT')).toBe('RESEARCH');
    expect(sectionForEntityType('PAGE')).toBeNull();
  });

  it('builds encoded term and query links', () => {
    expect(termSearchHref('machine learning')).toBe('/search?term=machine%20learning');
    expect(searchHref('retrieval & ranking')).toBe('/search?q=retrieval%20%26%20ranking');
  });
});
