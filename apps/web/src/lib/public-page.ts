import 'server-only';

import {
  getDefaultPool,
  getPublicPageByKind,
  getPublicPageBySlug,
  getSectionSettings,
  listPublicAchievements,
  listPublicEducation,
  listPublicExperience,
  listPublicProjects,
  listPublicPublications,
  listPublicResearchProjects,
  listPublicSkills,
  listPublishedArticles,
  type PublicPage,
} from '@portfolio/database';
import type { SiteSection } from '@portfolio/domain';
import { formatDate, formatPeriod } from '@portfolio/utilities';
import { cache } from 'react';

/**
 * Managed pages (§21, §108): a page and its ordered sections, each resolved against the records
 * of its kind. The same renderer serves the homepage, the About page and owner-created pages, so
 * there is one page system rather than one per route.
 */
export interface SectionItem {
  id: string;
  title: string;
  subtitle: string | null;
  meta: string | null;
  href: string | null;
  external: boolean;
}

export interface SectionView {
  id: string;
  kind: string;
  heading: string | null;
  body: string | null;
  ctaLabel: string | null;
  ctaDestination: string | null;
  items: SectionItem[];
}

export interface ManagedPageContent {
  page: PublicPage;
  sections: SectionView[];
}

/** A section kind is switched off through its public section switch (§107). */
const SWITCH_FOR_KIND: Record<string, SiteSection | null> = {
  HERO: null,
  INTRODUCTION: null,
  BIOGRAPHY: null,
  CUSTOM: null,
  FEATURED_PROJECTS: 'PROJECTS',
  FEATURED_RESEARCH: 'RESEARCH',
  SELECTED_PUBLICATIONS: 'PUBLICATIONS',
  EXPERIENCE: 'EXPERIENCE',
  EDUCATION: 'EDUCATION',
  SKILLS: 'SKILLS',
  ACHIEVEMENTS: 'ACHIEVEMENTS',
  ARTICLES: 'ARTICLES',
  TIMELINE: 'TIMELINE',
  CONTACT_CTA: 'CONTACT',
};

const TEXT_SECTION_KINDS = ['HERO', 'INTRODUCTION', 'BIOGRAPHY', 'CUSTOM', 'CONTACT_CTA'];

const DEFAULT_LIMIT = 6;

function yearRange(
  startDate: string | null,
  endDate: string | null,
  isCurrent: boolean,
): string | null {
  const start = startDate?.slice(0, 4);
  const end = isCurrent ? 'now' : endDate?.slice(0, 4);
  if (!start && !end) return null;
  return `${start ?? '—'}–${end ?? '—'}`;
}

async function itemsFor(kind: string, limit: number): Promise<SectionItem[]> {
  const db = getDefaultPool();

  switch (kind) {
    case 'FEATURED_PROJECTS': {
      const featured = await listPublicProjects(db, { limit, featuredOnly: true });
      const rows = featured.length > 0 ? featured : await listPublicProjects(db, { limit });
      return rows.map((project) => ({
        id: project.id,
        title: project.title,
        subtitle: project.summary,
        meta:
          formatPeriod(project) || yearRange(project.startDate, project.endDate, project.isCurrent),
        href: project.slug ? `/projects/${project.slug}` : null,
        external: false,
      }));
    }
    case 'FEATURED_RESEARCH': {
      const rows = await listPublicResearchProjects(db, { limit });
      return rows.map((project) => ({
        id: project.id,
        title: project.title,
        subtitle: project.summary,
        meta: formatPeriod(project) || null,
        href: project.slug ? `/research/${project.slug}` : null,
        external: false,
      }));
    }
    case 'SELECTED_PUBLICATIONS': {
      const rows = await listPublicPublications(db, { limit });
      return rows.map((publication) => ({
        id: publication.id,
        title: publication.title,
        subtitle: publication.venue ?? publication.publisher,
        meta: publication.startDate?.slice(0, 4) ?? null,
        href: publication.doi
          ? `https://doi.org/${publication.doi}`
          : (publication.externalUrl ?? null),
        external: true,
      }));
    }
    case 'EXPERIENCE': {
      const rows = await listPublicExperience(db, { limit });
      return rows.map((entry) => ({
        id: entry.id,
        title: entry.roleTitle,
        subtitle: entry.organization?.name ?? null,
        meta: formatPeriod(entry) || null,
        href: null,
        external: false,
      }));
    }
    case 'EDUCATION': {
      const rows = await listPublicEducation(db, { limit });
      return rows.map((entry) => ({
        id: entry.id,
        title: entry.degreeName,
        subtitle: [entry.fieldOfStudy, entry.institution?.name].filter(Boolean).join(' · ') || null,
        meta: formatPeriod(entry) || null,
        href: null,
        external: false,
      }));
    }
    case 'SKILLS': {
      const rows = await listPublicSkills(db, { limit: Math.max(limit, DEFAULT_LIMIT) });
      return rows.map((skill) => ({
        id: skill.id,
        title: skill.name,
        subtitle: skill.category?.name ?? null,
        meta: skill.proficiency.toLowerCase(),
        href: null,
        external: false,
      }));
    }
    case 'ACHIEVEMENTS': {
      const rows = await listPublicAchievements(db, { limit });
      return rows.map((achievement) => ({
        id: achievement.id,
        title: achievement.title,
        subtitle: achievement.description,
        meta: achievement.startDate?.slice(0, 4) ?? null,
        href: null,
        external: false,
      }));
    }
    case 'ARTICLES': {
      const rows = await listPublishedArticles(db, { limit });
      return rows.map((article) => ({
        id: article.id,
        title: article.title,
        subtitle: article.excerpt,
        meta: article.publishedAt ? formatDate(article.publishedAt) : null,
        href: article.slug ? `/writing/${article.slug}` : null,
        external: false,
      }));
    }
    default:
      return [];
  }
}

async function sectionsFor(page: PublicPage): Promise<SectionView[]> {
  const db = getDefaultPool();
  const switches = await getSectionSettings(db);
  const enabled = new Map(switches.map((setting) => [setting.section, setting.isEnabled]));

  const sections: SectionView[] = [];

  for (const section of page.sections) {
    const switchKey = SWITCH_FOR_KIND[section.kind] ?? null;
    if (switchKey && enabled.get(switchKey) === false) continue;

    const items = await itemsFor(section.kind, section.limitCount ?? DEFAULT_LIMIT);
    const isTextSection = TEXT_SECTION_KINDS.includes(section.kind);

    // A section with nothing to say renders nothing rather than an empty shell (§79).
    if (items.length === 0 && isTextSection && !section.bodyMd) continue;
    if (items.length === 0 && !isTextSection && !section.bodyMd) continue;

    sections.push({
      id: section.id,
      kind: section.kind,
      heading: section.heading,
      body: section.bodyMd,
      ctaLabel: section.ctaLabel,
      ctaDestination: section.ctaDestination,
      items,
    });
  }

  return sections;
}

export const loadPageByKind = cache(
  async (kind: 'HOME' | 'ABOUT'): Promise<ManagedPageContent | null> => {
    const page = await getPublicPageByKind(getDefaultPool(), kind);
    if (!page) return null;
    return { page, sections: await sectionsFor(page) };
  },
);

export const loadPageBySlug = cache(async (slug: string): Promise<ManagedPageContent | null> => {
  const page = await getPublicPageBySlug(getDefaultPool(), slug);
  // HOME and ABOUT have their own addresses; their slugs must not answer a second, duplicate URL.
  if (!page || page.kind !== 'CUSTOM') return null;
  return { page, sections: await sectionsFor(page) };
});
