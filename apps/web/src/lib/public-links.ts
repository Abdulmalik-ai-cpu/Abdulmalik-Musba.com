import type { SearchHit, SiteSection, TaxonomyEntityType } from '@portfolio/domain';

/**
 * Where a search hit points (§17, §50). Detail routes exist for projects, research, publications
 * and articles; the other types are listed on their section page, so the result links there
 * instead of inventing a URL that would 404.
 */
const detailPrefix: Partial<Record<TaxonomyEntityType, string>> = {
  PROJECT: '/projects',
  RESEARCH_PROJECT: '/research',
  ARTICLE: '/writing',
  PUBLICATION: '/publications',
  PAGE: '/pages',
};

const sectionByType: Record<TaxonomyEntityType, SiteSection | null> = {
  PROJECT: 'PROJECTS',
  PUBLICATION: 'PUBLICATIONS',
  ARTICLE: 'ARTICLES',
  RESEARCH_PROJECT: 'RESEARCH',
  EXPERIENCE: 'EXPERIENCE',
  EDUCATION: 'EDUCATION',
  ACHIEVEMENT: 'ACHIEVEMENTS',
  SKILL: 'SKILLS',
  PAGE: null,
};

const sectionIndex: Partial<Record<TaxonomyEntityType, string>> = {
  EXPERIENCE: '/experience',
  EDUCATION: '/education',
  ACHIEVEMENT: '/achievements',
  SKILL: '/skills',
};

export function searchHitHref(hit: Pick<SearchHit, 'entityType' | 'slug'>): string {
  const prefix = detailPrefix[hit.entityType];
  if (prefix && hit.slug) return `${prefix}/${hit.slug}`;
  const index = sectionIndex[hit.entityType];
  if (index) return index;
  return prefix ?? '/';
}

export function sectionForEntityType(entityType: TaxonomyEntityType): SiteSection | null {
  return sectionByType[entityType];
}

/** Tags and topics are browsable through search, so one URL family covers every vocabulary. */
export function termSearchHref(slug: string): string {
  return `/search?term=${encodeURIComponent(slug)}`;
}

export function searchHref(query: string): string {
  return `/search?q=${encodeURIComponent(query)}`;
}
