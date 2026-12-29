/**
 * Schema.org payloads (§26, §90). Pure functions: they take values that a page already loaded and
 * return JSON-LD objects. Nothing here guesses — an absent value stays absent rather than being
 * filled with a placeholder, so the markup can never claim more than the page shows.
 */

export type JsonLd = Record<string, unknown>;

export interface PersonInput {
  name: string;
  url: string;
  description?: string | null;
  imageUrl?: string | null;
  jobTitle?: string | null;
  sameAs?: readonly string[];
}

export function personSchema(input: PersonInput): JsonLd {
  const schema: JsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: input.name,
    url: input.url,
  };
  if (input.description) schema.description = input.description;
  if (input.imageUrl) schema.image = input.imageUrl;
  if (input.jobTitle) schema.jobTitle = input.jobTitle;
  if (input.sameAs && input.sameAs.length > 0) schema.sameAs = [...input.sameAs];
  return schema;
}

export interface WebSiteInput {
  name: string;
  url: string;
  description?: string | null;
  searchPath?: string | null;
}

export function webSiteSchema(input: WebSiteInput): JsonLd {
  const schema: JsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: input.name,
    url: input.url,
  };
  if (input.description) schema.description = input.description;
  if (input.searchPath) {
    schema.potentialAction = {
      '@type': 'SearchAction',
      target: `${input.url.replace(/\/+$/, '')}${input.searchPath}?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    };
  }
  return schema;
}

export interface ArticleInput {
  title: string;
  url: string;
  description?: string | null;
  datePublished?: string | null;
  dateModified?: string | null;
  imageUrl?: string | null;
  authorName?: string | null;
}

export function articleSchema(input: ArticleInput): JsonLd {
  const schema: JsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: input.title,
    url: input.url,
  };
  if (input.description) schema.description = input.description;
  if (input.datePublished) schema.datePublished = input.datePublished;
  if (input.dateModified) schema.dateModified = input.dateModified;
  if (input.imageUrl) schema.image = input.imageUrl;
  if (input.authorName) schema.author = { '@type': 'Person', name: input.authorName };
  return schema;
}

export interface ScholarlyArticleInput {
  title: string;
  url: string;
  description?: string | null;
  datePublished?: string | null;
  venue?: string | null;
  publisher?: string | null;
  doi?: string | null;
  authors?: readonly string[];
}

export function scholarlyArticleSchema(input: ScholarlyArticleInput): JsonLd {
  const schema: JsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ScholarlyArticle',
    headline: input.title,
    url: input.url,
  };
  if (input.description) schema.description = input.description;
  if (input.datePublished) schema.datePublished = input.datePublished;
  if (input.venue) schema.isPartOf = { '@type': 'Periodical', name: input.venue };
  if (input.publisher) schema.publisher = { '@type': 'Organization', name: input.publisher };
  if (input.doi) {
    schema.identifier = { '@type': 'PropertyValue', propertyID: 'DOI', value: input.doi };
  }
  if (input.authors && input.authors.length > 0) {
    schema.author = input.authors.map((name) => ({ '@type': 'Person', name }));
  }
  return schema;
}

export interface CreativeWorkInput {
  name: string;
  url: string;
  description?: string | null;
  dateCreated?: string | null;
  keywords?: readonly string[];
  codeRepository?: string | null;
  authorName?: string | null;
}

export function creativeWorkSchema(input: CreativeWorkInput): JsonLd {
  const schema: JsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CreativeWork',
    name: input.name,
    url: input.url,
  };
  if (input.description) schema.description = input.description;
  if (input.dateCreated) schema.dateCreated = input.dateCreated;
  if (input.keywords && input.keywords.length > 0) schema.keywords = input.keywords.join(', ');
  if (input.codeRepository) schema.codeRepository = input.codeRepository;
  if (input.authorName) schema.author = { '@type': 'Person', name: input.authorName };
  return schema;
}

export interface Crumb {
  name: string;
  url: string;
}

export function breadcrumbSchema(crumbs: readonly Crumb[]): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: crumb.url,
    })),
  };
}
