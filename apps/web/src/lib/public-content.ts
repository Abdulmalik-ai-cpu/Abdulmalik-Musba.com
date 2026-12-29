import 'server-only';

import {
  getDefaultPool,
  getPublicArticleBySlug,
  getPublicProjectBySlug,
  getPublicPublicationBySlug,
  getPublicResearchProjectBySlug,
  getPublicTaxonomyTerms,
  getSectionSettings,
  listPublicSitemapEntries,
  searchPublicContent,
  listPublicAchievements,
  listPublicEducation,
  listPublicExperience,
  listPublicProjects,
  listPublicPublications,
  listPublicResearchAreas,
  listPublicResearchProjects,
  listPublicSkills,
  listPublicTimeline,
  listPublishedArticles,
  type PublicResearchArea,
  type PublicTaxonomyTerm,
  type PublicationDetail,
  type ResearchProjectDetail,
  type SearchResult,
  type SitemapEntry,
} from '@portfolio/database';
import { siteSectionValues } from '@portfolio/domain';
import type {
  Achievement,
  Article,
  Education,
  Experience,
  Project,
  Publication,
  ResearchProject,
  SiteSection,
  Skill,
  TimelineEntry,
} from '@portfolio/domain';
import { cache } from 'react';
import { publicCopy } from '@/lib/public-copy';
import { buildTimeline, timelineSources, type TimelineNode } from '@/lib/timeline';

/**
 * Every public page reads through this module (§20). A page never queries the database directly
 * and never holds its own copy of content, so the portal stays the single source of truth.
 */
export type Loaded<T> = { status: 'ready'; data: T } | { status: 'unavailable' };

async function attempt<T>(load: () => Promise<T>): Promise<Loaded<T>> {
  try {
    return { status: 'ready', data: await load() };
  } catch (error) {
    console.error('[public-content] content source unavailable', error);
    return { status: 'unavailable' };
  }
}

export type SectionSwitches = ReadonlyMap<SiteSection, boolean>;

/**
 * Public section switches (§107). A section without a stored row is enabled: switching a section
 * off is an explicit act in the portal, never an accident of a missing default.
 */
export const loadSectionSwitches = cache(async (): Promise<SectionSwitches> => {
  try {
    const rows = await getSectionSettings(getDefaultPool());
    return new Map(rows.map((row) => [row.section as SiteSection, row.isEnabled] as const));
  } catch {
    return new Map();
  }
});

export function isSectionEnabled(switches: SectionSwitches, section: SiteSection): boolean {
  return switches.get(section) !== false;
}

export function sectionPredicate(switches: SectionSwitches): (section: SiteSection) => boolean {
  return (section) => isSectionEnabled(switches, section);
}

export const loadEducation = cache((): Promise<Loaded<Education[]>> =>
  attempt(() => listPublicEducation(getDefaultPool())),
);

export const loadExperience = cache((): Promise<Loaded<Experience[]>> =>
  attempt(() => listPublicExperience(getDefaultPool())),
);

export const loadResearch = cache((): Promise<Loaded<ResearchProject[]>> =>
  attempt(() => listPublicResearchProjects(getDefaultPool())),
);

export const loadResearchAreas = cache((): Promise<Loaded<PublicResearchArea[]>> =>
  attempt(() => listPublicResearchAreas(getDefaultPool())),
);

export const loadResearchDetail = cache(
  (slug: string): Promise<Loaded<ResearchProjectDetail | null>> =>
    attempt(() => getPublicResearchProjectBySlug(getDefaultPool(), slug)),
);

export const loadProjects = cache((): Promise<Loaded<Project[]>> =>
  attempt(() => listPublicProjects(getDefaultPool())),
);

export const loadProjectDetail = cache((slug: string): Promise<Loaded<Project | null>> =>
  attempt(() => getPublicProjectBySlug(getDefaultPool(), slug)),
);

export const loadPublications = cache((): Promise<Loaded<Publication[]>> =>
  attempt(() => listPublicPublications(getDefaultPool())),
);

export const loadPublicationDetail = cache(
  (slug: string): Promise<Loaded<PublicationDetail | null>> =>
    attempt(() => getPublicPublicationBySlug(getDefaultPool(), slug)),
);

export const loadTaxonomyTerms = cache(
  (entityType: string, entityId: string): Promise<Loaded<PublicTaxonomyTerm[]>> =>
    attempt(() => getPublicTaxonomyTerms(getDefaultPool(), entityType, entityId)),
);

export const loadSkills = cache((): Promise<Loaded<Skill[]>> =>
  attempt(() => listPublicSkills(getDefaultPool())),
);

export const loadAchievements = cache((): Promise<Loaded<Achievement[]>> =>
  attempt(() => listPublicAchievements(getDefaultPool())),
);

export const loadArticles = cache((): Promise<Loaded<Article[]>> =>
  attempt(() => listPublishedArticles(getDefaultPool())),
);

export const loadArticle = cache((slug: string): Promise<Loaded<Article | null>> =>
  attempt(() => getPublicArticleBySlug(getDefaultPool(), slug)),
);

export const loadMilestones = cache((): Promise<Loaded<TimelineEntry[]>> =>
  attempt(() => listPublicTimeline(getDefaultPool())),
);

/**
 * The timeline is composed from every record source (§10). It returns nothing at all when a
 * source cannot be read: a partial timeline would put events in the wrong order.
 */
export const loadTimelineNodes = cache(async (): Promise<Loaded<TimelineNode[]>> => {
  const [education, experience, research, projects, publications, achievements, milestones] =
    await Promise.all([
      loadEducation(),
      loadExperience(),
      loadResearch(),
      loadProjects(),
      loadPublications(),
      loadAchievements(),
      loadMilestones(),
    ]);

  const sources = [
    education,
    experience,
    research,
    projects,
    publications,
    achievements,
    milestones,
  ];
  if (sources.some((source) => source.status === 'unavailable')) {
    return { status: 'unavailable' };
  }

  return {
    status: 'ready',
    data: buildTimeline(
      timelineSources({
        education: education.status === 'ready' ? education.data : [],
        experience: experience.status === 'ready' ? experience.data : [],
        research: research.status === 'ready' ? research.data : [],
        projects: projects.status === 'ready' ? projects.data : [],
        publications: publications.status === 'ready' ? publications.data : [],
        achievements: achievements.status === 'ready' ? achievements.data : [],
        milestones: milestones.status === 'ready' ? milestones.data : [],
      }),
      { presentLabel: publicCopy.present },
    ),
  };
});

/**
 * Website search (§17). Disabled sections are removed before the query runs, so a section the
 * owner has switched off cannot be reached through search either.
 */
export const loadSearchResults = cache((query: string): Promise<Loaded<SearchResult[]>> =>
  attempt(async () => {
    const switches = await loadSectionSwitches();
    const sections = siteSectionValues.filter((section) => isSectionEnabled(switches, section));
    return searchPublicContent(getDefaultPool(), query, { sections });
  }),
);

/** Sitemap data (§26). Only public, published records are returned by the database view. */
export const loadSitemapEntries = cache((): Promise<Loaded<SitemapEntry[]>> =>
  attempt(() => listPublicSitemapEntries(getDefaultPool())),
);
