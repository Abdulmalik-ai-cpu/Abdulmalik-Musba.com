import type { Article, Project, Publication, ResearchProject } from '@portfolio/domain';
import { formatDate, formatPeriod } from '@portfolio/utilities';
import { publicCopy, valueLabels } from '@/lib/public-copy';

/**
 * Records become cards through these mappers, so every card in the site has the same shape and
 * the presentation layer never reaches into a database record itself (§75).
 */
export interface CardContent {
  title: string;
  href: string | null;
  external: boolean;
  eyebrow: string | null;
  summary: string | null;
  meta: string | null;
  tags: string[];
}

function firstSentenceOrSummary(value: string | null, max = 220): string | null {
  if (!value) return null;
  const text = value.replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export function toProjectCard(project: Project): CardContent {
  return {
    title: project.title,
    href: `/projects/${project.slug}`,
    external: false,
    eyebrow: project.roleTitle,
    summary: firstSentenceOrSummary(project.summary ?? project.description),
    meta: formatPeriod(project) || null,
    tags: project.technologies.slice(0, 6),
  };
}

export function toResearchCard(research: ResearchProject): CardContent {
  return {
    title: research.title,
    href: `/research/${research.slug}`,
    external: false,
    eyebrow: research.researchAreas.map((area) => area.name).join(' · ') || null,
    summary: firstSentenceOrSummary(research.summary ?? research.researchQuestion),
    meta: formatPeriod(research) || null,
    tags: [],
  };
}

export function toPublicationCard(publication: Publication): CardContent {
  return {
    title: publication.title,
    href: publication.doi
      ? `https://doi.org/${publication.doi}`
      : (publication.externalUrl ?? null),
    external: Boolean(publication.doi ?? publication.externalUrl),
    eyebrow: valueLabels.publicationType[publication.publicationType],
    summary: firstSentenceOrSummary(publication.abstract),
    meta: [publication.venue ?? publication.publisher, publication.startDate?.slice(0, 4) ?? null]
      .filter(Boolean)
      .join(' · '),
    tags: publication.keywords.slice(0, 5),
  };
}

export function toArticleCard(article: Article): CardContent {
  const published = article.publishedAt ?? article.scheduledFor;
  return {
    title: article.title,
    href: `/writing/${article.slug}`,
    external: false,
    eyebrow: null,
    summary: firstSentenceOrSummary(article.excerpt),
    meta: [
      published ? formatDate(published) : null,
      article.readingMinutes ? publicCopy.labels.readingTime(article.readingMinutes) : null,
    ]
      .filter(Boolean)
      .join(' · '),
    tags: [],
  };
}
