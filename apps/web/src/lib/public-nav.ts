import type { SiteSection } from '@portfolio/domain';

/**
 * The route each public section lives at (§9, §107). Navigation destinations are configuration,
 * but the mapping from a destination to a section switch is fixed so a switched-off section can
 * never be linked to from a menu.
 */
export const SECTION_ROUTES: Record<SiteSection, string> = {
  PROJECTS: '/projects',
  RESEARCH: '/research',
  PUBLICATIONS: '/publications',
  ARTICLES: '/writing',
  SKILLS: '/skills',
  EDUCATION: '/education',
  EXPERIENCE: '/experience',
  ACHIEVEMENTS: '/achievements',
  TIMELINE: '/timeline',
  CONTACT: '/contact',
  SEARCH: '/search',
};

function normalise(path: string): string {
  const [pathname] = path.split(/[?#]/);
  const trimmed = (pathname ?? '').replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/** Which section a stored navigation destination points at, if any. */
export function sectionForPath(destination: string): SiteSection | null {
  const path = normalise(destination);

  for (const [section, route] of Object.entries(SECTION_ROUTES) as Array<[SiteSection, string]>) {
    if (path === route || path.startsWith(`${route}/`)) return section;
  }

  return null;
}

export interface NavigableItem {
  destination: string;
}

/**
 * Drops menu items that point at a switched-off section (§107: a disabled section must not
 * produce a broken link or an empty page). Unknown destinations — the owner's own pages and
 * external links — are always kept.
 */
export function filterEnabledNavigation<T extends NavigableItem>(
  items: readonly T[],
  isEnabled: (section: SiteSection) => boolean,
): T[] {
  return items.filter((item) => {
    const section = sectionForPath(item.destination);
    return section === null || isEnabled(section);
  });
}
