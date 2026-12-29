/**
 * Public URL policy (§50, §51). Routes are part of the contract with the outside world, so the
 * mapping lives in the domain layer and both the portal and the public site read it from here
 * instead of repeating string literals.
 */

export const entityPublicPaths = {
  project: '/projects',
  research_project: '/research',
  publication: '/publications',
  article: '/writing',
  page: '/pages',
} as const;

export type SluggedEntityKey = keyof typeof entityPublicPaths;

/** The public URL of a record, or null when that entity has no page of its own. */
export function publicPathForEntity(entity: string, slug: string | null): string | null {
  if (!slug) return null;
  if (!Object.hasOwn(entityPublicPaths, entity)) return null;
  const base = entityPublicPaths[entity as SluggedEntityKey];
  return `${base}/${slug}`;
}

/** `/Projects/My-Thing/` and `/projects/my-thing` are the same URL (§51). */
export function normalisePath(value: string): string {
  const trimmed = value.trim().toLowerCase();
  const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const withoutTrailingSlash = withLeadingSlash.replace(/\/+$/, '');
  return withoutTrailingSlash === '' ? '/' : withoutTrailingSlash;
}
