import { formatPeriod } from '@portfolio/utilities';
import type {
  Achievement,
  Education,
  Experience,
  Project,
  Publication,
  ResearchProject,
  TimelineEntry,
} from '@portfolio/domain';

/**
 * The personal timeline (§10) is derived, not stored twice: education, experience, research,
 * projects, publications, achievements and any stand-alone milestones are merged here. A record
 * added in the portal appears on the timeline with no second entry to maintain.
 */
export type TimelineKind =
  'EDUCATION' | 'EXPERIENCE' | 'RESEARCH' | 'PROJECT' | 'PUBLICATION' | 'ACHIEVEMENT' | 'MILESTONE';

export interface TimelineSource {
  id: string;
  kind: TimelineKind;
  title: string;
  subtitle?: string | null;
  summary?: string | null;
  href?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  isCurrent?: boolean;
}

export interface TimelineNode {
  id: string;
  kind: TimelineKind;
  title: string;
  subtitle: string | null;
  summary: string | null;
  href: string | null;
  period: string;
  /** Year used for grouping; empty parts are grouped under `null`. */
  year: number | null;
  sortKey: string;
}

export interface TimelineGroup {
  year: number | null;
  nodes: TimelineNode[];
}

function sortDate(source: TimelineSource): string {
  return source.startDate ?? source.endDate ?? '';
}

function yearOf(source: TimelineSource): number | null {
  const date = sortDate(source);
  if (date.length < 4) return null;
  const year = Number(date.slice(0, 4));
  return Number.isFinite(year) ? year : null;
}

/**
 * Newest first. Records without a date follow dated ones, keeping the timeline honest about the
 * undated material instead of guessing a position.
 */
export function buildTimeline(
  sources: readonly TimelineSource[],
  options: { presentLabel?: string } = {},
): TimelineNode[] {
  return sources
    .map((source) => ({
      id: `${source.kind}:${source.id}`,
      kind: source.kind,
      title: source.title,
      subtitle: source.subtitle ?? null,
      summary: source.summary ?? null,
      href: source.href ?? null,
      period: formatPeriod(
        {
          startDate: source.startDate ?? null,
          endDate: source.endDate ?? null,
          isCurrent: source.isCurrent ?? false,
        },
        options,
      ),
      year: yearOf(source),
      sortKey: sortDate(source),
    }))
    .sort((a, b) => {
      if (a.sortKey !== b.sortKey) {
        if (a.sortKey === '') return 1;
        if (b.sortKey === '') return -1;
        return b.sortKey.localeCompare(a.sortKey);
      }
      if (a.year !== b.year) return (b.year ?? 0) - (a.year ?? 0);
      return a.title.localeCompare(b.title);
    });
}

/** Timeline rendering groups by year (§10); undated nodes collect in a final "Undated" group. */
export function groupTimeline(nodes: readonly TimelineNode[]): TimelineGroup[] {
  const groups: TimelineGroup[] = [];

  for (const node of nodes) {
    const last = groups[groups.length - 1];
    if (last && last.year === node.year) {
      last.nodes.push(node);
    } else {
      groups.push({ year: node.year, nodes: [node] });
    }
  }

  return groups;
}

export interface TimelineInputs {
  education: Education[];
  experience: Experience[];
  research: ResearchProject[];
  projects: Project[];
  publications: Publication[];
  achievements: Achievement[];
  milestones: TimelineEntry[];
}

function truncate(value: string | null, max = 180): string | null {
  if (!value) return null;
  const text = value.trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/**
 * Flattens the published records into timeline sources. Each record contributes once, at the
 * period the owner entered, so the timeline cannot drift from the underlying tables.
 */
export function timelineSources(input: TimelineInputs): TimelineSource[] {
  return [
    ...input.education.map((record) => ({
      id: record.id,
      kind: 'EDUCATION' as const,
      title: record.degreeName,
      subtitle: [record.fieldOfStudy, record.institution.name].filter(Boolean).join(' · ') || null,
      startDate: record.startDate,
      endDate: record.endDate,
      isCurrent: record.isCurrent,
    })),
    ...input.experience.map((record) => ({
      id: record.id,
      kind: 'EXPERIENCE' as const,
      title: record.roleTitle,
      subtitle: record.organization.name,
      startDate: record.startDate,
      endDate: record.endDate,
      isCurrent: record.isCurrent,
    })),
    ...input.research.map((record) => ({
      id: record.id,
      kind: 'RESEARCH' as const,
      title: record.title,
      subtitle: record.organization?.name ?? null,
      summary: truncate(record.summary),
      href: `/research/${record.slug}`,
      startDate: record.startDate,
      endDate: record.endDate,
      isCurrent: record.isCurrent,
    })),
    ...input.projects.map((record) => ({
      id: record.id,
      kind: 'PROJECT' as const,
      title: record.title,
      subtitle: record.organization?.name ?? null,
      summary: truncate(record.summary),
      href: `/projects/${record.slug}`,
      startDate: record.startDate,
      endDate: record.endDate,
      isCurrent: record.isCurrent,
    })),
    ...input.publications.map((record) => ({
      id: record.id,
      kind: 'PUBLICATION' as const,
      title: record.title,
      subtitle: record.venue ?? record.publisher,
      startDate: record.startDate,
      endDate: record.endDate,
      isCurrent: record.isCurrent,
    })),
    ...input.achievements.map((record) => ({
      id: record.id,
      kind: 'ACHIEVEMENT' as const,
      title: record.title,
      subtitle: record.organization?.name ?? null,
      summary: truncate(record.description),
      startDate: record.startDate,
      endDate: record.endDate,
      isCurrent: record.isCurrent,
    })),
    ...input.milestones.map((record) => ({
      id: record.id,
      kind: 'MILESTONE' as const,
      title: record.title,
      subtitle: record.organization?.name ?? record.category,
      summary: truncate(record.summary),
      startDate: record.startDate,
      endDate: record.endDate,
      isCurrent: record.isCurrent,
    })),
  ];
}
