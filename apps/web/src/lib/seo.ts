import type { RobotsPolicy } from '@portfolio/domain';
import type { Metadata } from 'next';

/**
 * One metadata builder for every public page (§26, §90). Pages supply their title, description,
 * canonical path and image; this function supplies the rest, so no page can ship a canonical URL
 * without Open Graph data or forget the site-wide robots switch.
 */

export const DEFAULT_SITE_DESCRIPTION =
  'A long-life personal portfolio: identity, education, experience, research, projects, publications, writing and achievements.';

export interface SeoContext {
  siteName: string;
  description: string | null;
  tagline: string | null;
  shareImageUrl: string | null;
  robotsPolicy: RobotsPolicy;
  maintenance: boolean;
}

export interface PageSeoInput {
  site: SeoContext;
  title: string;
  /** Falls back to the site description, then to a neutral site description. Never invented facts. */
  description?: string | null;
  /** Public path only; the canonical address is derived from it, never stored separately. */
  path: string;
  imageUrl?: string | null;
  imageAlt?: string | null;
  type?: 'website' | 'article';
  publishedTime?: string | null;
  modifiedTime?: string | null;
  authorName?: string | null;
  /** A record-level NOINDEX overrides the site index policy for that record only (§89). */
  robotsPolicy?: RobotsPolicy | null;
  /** Not-found and unavailable surfaces must not be indexed. */
  noIndex?: boolean;
}

function descriptionFor(input: PageSeoInput): string {
  const candidates = [
    input.description,
    input.site.description,
    input.site.tagline,
    DEFAULT_SITE_DESCRIPTION,
  ];
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (trimmed) return trimmed;
  }
  return DEFAULT_SITE_DESCRIPTION;
}

export function buildPageMetadata(input: PageSeoInput): Metadata {
  const description = descriptionFor(input);
  const image = input.imageUrl?.trim() || input.site.shareImageUrl;
  const index =
    !input.noIndex &&
    !input.site.maintenance &&
    input.site.robotsPolicy === 'INDEX' &&
    input.robotsPolicy !== 'NOINDEX';

  return {
    title: input.title,
    description,
    alternates: { canonical: input.path },
    robots: { index, follow: index },
    openGraph: {
      type: input.type ?? 'website',
      title: input.title,
      description,
      url: input.path,
      siteName: input.site.siteName,
      locale: 'en_GB',
      images: image ? [{ url: image, alt: input.imageAlt ?? undefined }] : undefined,
      publishedTime: input.type === 'article' ? (input.publishedTime ?? undefined) : undefined,
      modifiedTime: input.type === 'article' ? (input.modifiedTime ?? undefined) : undefined,
      authors: input.authorName ? [input.authorName] : undefined,
    },
    twitter: {
      card: image ? 'summary_large_image' : 'summary',
      title: input.title,
      description,
      images: image ? [image] : undefined,
    },
  };
}
