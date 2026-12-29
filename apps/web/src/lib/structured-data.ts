import type {
  Article,
  CanonicalIdentity,
  Project,
  Publication,
  ResearchProject,
} from '@portfolio/domain';

/**
 * JSON-LD builders (§26). Values come only from published records; a field that is not known is
 * omitted rather than filled with a placeholder.
 */

export type JsonLdObject = Record<string, unknown>;

function compact(value: JsonLdObject): JsonLdObject {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== null && entry !== undefined && entry !== ''),
  );
}

export function webSiteSchema(input: {
  siteName: string;
  origin: string;
  searchPath?: string;
}): JsonLdObject {
  return compact({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: input.siteName,
    url: input.origin,
    potentialAction: input.searchPath
      ? {
          '@type': 'SearchAction',
          target: `${input.origin}${input.searchPath}?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        }
      : undefined,
  });
}

export function personSchema(identity: CanonicalIdentity, origin: string): JsonLdObject | null {
  const { person, externalProfiles } = identity;
  const name = person.displayName ?? person.fullName;
  if (!name?.trim()) return null;

  return compact({
    '@context': 'https://schema.org',
    '@type': 'Person',
    name,
    alternateName: person.displayName && person.fullName ? person.fullName : undefined,
    jobTitle: person.professionalTitle,
    description: person.shortIntro,
    email: person.contactEmail,
    url: origin,
    image: person.profileMedia ? `${origin}/api/v1/media/${person.profileMedia.id}` : undefined,
    sameAs: externalProfiles.length > 0 ? externalProfiles.map((profile) => profile.url) : undefined,
    knowsLanguage:
      identity.languages.length > 0
        ? identity.languages.map((language) => language.label ?? language.languageCode)
        : undefined,
  });
}

export function articleSchema(input: {
  article: Article;
  origin: string;
  siteName: string;
  authorName?: string | null;
  imageUrl?: string | null;
}): JsonLdObject {
  const published = input.article.publishedAt ?? input.article.scheduledFor;
  return compact({
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: input.article.seoTitle ?? input.article.title,
    description: input.article.seoDescription ?? input.article.excerpt,
    url: `${input.origin}/writing/${input.article.slug}`,
    mainEntityOfPage: `${input.origin}/writing/${input.article.slug}`,
    datePublished: published ?? undefined,
    dateModified: input.article.updatedAt,
    image: input.imageUrl ?? undefined,
    author: input.authorName ? { '@type': 'Person', name: input.authorName } : undefined,
    publisher: { '@type': 'Organization', name: input.siteName },
    isPartOf: { '@type': 'WebSite', name: input.siteName, url: input.origin },
  });
}

export function publicationSchema(input: {
  publication: Publication;
  origin: string;
  siteName: string;
}): JsonLdObject {
  const publication = input.publication;
  return compact({
    '@context': 'https://schema.org',
    '@type': 'ScholarlyArticle',
    headline: publication.seoTitle ?? publication.title,
    description: publication.seoDescription ?? publication.abstract,
    url: `${input.origin}/publications/${publication.slug}`,
    datePublished: publication.startDate ?? undefined,
    dateModified: publication.updatedAt,
    identifier: publication.doi ?? undefined,
    sameAs: publication.doi ? `https://doi.org/${publication.doi}` : publication.externalUrl,
    author:
      publication.authors.length > 0
        ? publication.authors.map((name) => ({ '@type': 'Person', name }))
        : undefined,
    isPartOf: publication.venue
      ? { '@type': 'Periodical', name: publication.venue }
      : { '@type': 'WebSite', name: input.siteName, url: input.origin },
  });
}

export function projectSchema(input: {
  project: Project;
  origin: string;
  siteName: string;
}): JsonLdObject {
  const project = input.project;
  return compact({
    '@context': 'https://schema.org',
    '@type': 'CreativeWork',
    name: project.seoTitle ?? project.title,
    description: project.seoDescription ?? project.summary,
    url: `${input.origin}/projects/${project.slug}`,
    dateCreated: project.startDate ?? undefined,
    dateModified: project.updatedAt,
    codeRepository: project.repositoryUrl,
    sameAs: project.liveUrl,
    keywords: project.technologies.length > 0 ? project.technologies.join(', ') : undefined,
    isPartOf: { '@type': 'WebSite', name: input.siteName, url: input.origin },
  });
}

export function researchSchema(input: {
  research: ResearchProject;
  origin: string;
  siteName: string;
}): JsonLdObject {
  const research = input.research;
  return compact({
    '@context': 'https://schema.org',
    '@type': 'ScholarlyArticle',
    headline: research.seoTitle ?? research.title,
    description: research.seoDescription ?? research.summary,
    url: `${input.origin}/research/${research.slug}`,
    datePublished: research.startDate ?? undefined,
    dateModified: research.updatedAt,
    keywords:
      research.researchAreas.length > 0
        ? research.researchAreas.map((area) => area.name).join(', ')
        : undefined,
    isPartOf: { '@type': 'WebSite', name: input.siteName, url: input.origin },
  });
}

export function breadcrumbSchema(items: Array<{ name: string; path: string }>, origin: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${origin}${item.path}`,
    })),
  };
}
