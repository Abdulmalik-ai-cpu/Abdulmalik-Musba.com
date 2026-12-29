import 'server-only';

import {
  getDefaultPool,
  listContentSitemapRows,
  listPublicTerms,
  listSeoRecords,
  listTermsBySlug,
  listTermsForEntities,
  listTermsForEntity,
  resolveRedirect,
  searchPublicContent,
  type ContentSitemapRow,
  type ResolvedRedirect,
} from '@portfolio/database';
import type { SearchHit, SeoRecord, TaxonomyEntityType, TaxonomyTerm } from '@portfolio/domain';
import { cache } from 'react';
import { cachedPublic } from '@/lib/public-cache';
import { loadSectionSwitches, type Loaded, sectionPredicate } from '@/lib/public-content';
import { sectionForEntityType } from '@/lib/public-links';

/**
 * Reads for the discovery layer (§17, §18, §51). Every function degrades instead of throwing:
 * a missing database hides search results and tags, but it must not take the page down.
 */

async function safely<T>(fallback: T, load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    console.error('[public-discovery] read failed', error);
    return fallback;
  }
}

export type RedirectTarget = ResolvedRedirect;

export interface SearchRequest {
  query: string;
  termSlug?: string | null;
}

/** A result whose section has been switched off is not shown, exactly as its page 404s (§107). */
export async function searchContent(request: SearchRequest): Promise<Loaded<SearchHit[]>> {
  const switches = await loadSectionSwitches();
  const enabled = sectionPredicate(switches);

  try {
    const hits = await searchPublicContent(getDefaultPool(), {
      query: request.query,
      termSlug: request.termSlug ?? null,
    });
    return {
      status: 'ready',
      data: hits.filter((hit) => {
        const section = sectionForEntityType(hit.entityType);
        return section === null || enabled(section);
      }),
    };
  } catch (error) {
    console.error('[public-discovery] search unavailable', error);
    return { status: 'unavailable' };
  }
}

export const loadTermsFor = cachedPublic(
  ['public-terms-for'],

  async (entityType: TaxonomyEntityType, entityId: string): Promise<TaxonomyTerm[]> =>
    safely<TaxonomyTerm[]>([], () => listTermsForEntity(getDefaultPool(), entityType, entityId)),
);

export const loadTermsForMany = cache(
  async (entityType: TaxonomyEntityType, entityIds: readonly string[]) =>
    safely(new Map<string, TaxonomyTerm[]>(), () =>
      listTermsForEntities(getDefaultPool(), entityType, entityIds),
    ),
);

export const loadTermsBySlug = cachedPublic(
  ['public-terms-by-slug'],
  async (slug: string): Promise<TaxonomyTerm[]> =>
    safely<TaxonomyTerm[]>([], () => listTermsBySlug(getDefaultPool(), slug)),
);

export const loadTerms = cachedPublic(['public-terms'], async (): Promise<TaxonomyTerm[]> =>
  safely<TaxonomyTerm[]>([], () => listPublicTerms(getDefaultPool())),
);

export const loadContentSitemapRows = cachedPublic(
  ['public-sitemap'],
  async (): Promise<ContentSitemapRow[]> =>
    safely<ContentSitemapRow[]>([], () => listContentSitemapRows(getDefaultPool())),
);

export const loadSeoRecords = cachedPublic(['public-seo'], async (): Promise<SeoRecord[]> =>
  safely<SeoRecord[]>([], () => listSeoRecords(getDefaultPool())),
);

/** The catch-all asks this question once per 404-shaped request (§51). */
export async function findRedirect(path: string): Promise<ResolvedRedirect | null> {
  return safely<ResolvedRedirect | null>(null, () => resolveRedirect(getDefaultPool(), path));
}
