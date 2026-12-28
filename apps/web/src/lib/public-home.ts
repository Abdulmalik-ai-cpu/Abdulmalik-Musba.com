import {
  getDefaultPool,
  getPublicPageByKind,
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

export interface HomeSectionItem {
  id: string;
  title: string;
  subtitle: string | null;
  meta: string | null;
  href: string | null;
}

export interface HomeSectionView {
  id: string;
  kind: string;
  heading: string | null;
  body: string | null;
  ctaLabel: string | null;
  ctaDestination: string | null;
  items: HomeSectionItem[];
}

export interface HomePageContent {
  page: PublicPage;
  sections: HomeSectionView[];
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

async function itemsFor(kind: string, limit: number): Promise<HomeSectionItem[]> {
  const db = getDefaultPool();

  switch (kind) {
    case 'FEATURED_PROJECTS': {
      const rows = await listPublicProjects(db, { limit, featuredOnly: true });
      const fallback = rows.length > 0 ? rows : await listPublicProjects(db, { limit });
      return fallback.map((project) => ({
        id: project.id,
        title: project.title,
        subtitle: project.summary,
        meta: yearRange(project.startDate, project.endDate, project.isCurrent),
        href: project.slug ? `/projects/${project.slug}` : null,
      }));
    }
    case 'FEATURED_RESEARCH': {
      const rows = await listPublicResearchProjects(db, { limit });
      return rows.map((project) => ({
        id: project.id,
        title: project.title,
        subtitle: project.summary,
        meta: yearRange(project.startDate, project.endDate, project.isCurrent),
        href: project.slug ? `/research/${project.slug}` : null,
      }));
    }
    case 'SELECTED_PUBLICATIONS': {
      const rows = await listPublicPublications(db, { limit });
      return rows.map((publication) => ({
        id: publication.id,
        title: publication.title,
        subtitle: publication.venue ?? publication.publisher,
        meta: publication.startDate?.slice(0, 4) ?? null,
        href: publication.doi ? `https://doi.org/${publication.doi}` : publication.externalUrl,
      }));
    }
    case 'EXPERIENCE': {
      const rows = await listPublicExperience(db, { limit });
      return rows.map((entry) => ({
        id: entry.id,
        title: entry.roleTitle,
        subtitle: entry.organization?.name ?? null,
        meta: yearRange(entry.startDate, entry.endDate, entry.isCurrent),
        href: null,
      }));
    }
    case 'EDUCATION': {
      const rows = await listPublicEducation(db, { limit });
      return rows.map((entry) => ({
        id: entry.id,
        title: entry.degreeName,
        subtitle: [entry.fieldOfStudy, entry.institution?.name].filter(Boolean).join(' · ') || null,
        meta: yearRange(entry.startDate, entry.endDate, entry.isCurrent),
        href: null,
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
      }));
    }
    case 'ARTICLES': {
      const rows = await listPublishedArticles(db, { limit });
      return rows.map((article) => ({
        id: article.id,
        title: article.title,
        subtitle: article.excerpt,
        meta: article.publishedAt?.slice(0, 10) ?? null,
        href: article.slug ? `/blog/${article.slug}` : null,
      }));
    }
    default:
      return [];
  }
}

/**
 * The homepage as configured (§21, §108). Sections render in stored order; a section whose kind
 * is switched off, hidden, or empty renders nothing rather than an empty shell.
 */
export async function loadHomePage(): Promise<HomePageContent | null> {
  const db = getDefaultPool();
  const page = await getPublicPageByKind(db, 'HOME');
  if (!page) return null;

  const switches = await getSectionSettings(db);
  const enabled = new Map(switches.map((setting) => [setting.section, setting.isEnabled]));

  const sections: HomeSectionView[] = [];

  for (const section of page.sections) {
    const switchKey = SWITCH_FOR_KIND[section.kind] ?? null;
    if (switchKey && enabled.get(switchKey) === false) continue;

    const limit = section.limitCount ?? DEFAULT_LIMIT;
    const items = await itemsFor(section.kind, limit);
    const isTextSection = ['HERO', 'INTRODUCTION', 'BIOGRAPHY', 'CUSTOM', 'CONTACT_CTA'].includes(
      section.kind,
    );

    if (items.length === 0 && isTextSection && !section.bodyMd) continue;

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

  return { page, sections };
}
