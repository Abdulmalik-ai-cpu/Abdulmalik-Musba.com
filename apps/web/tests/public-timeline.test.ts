import type {
  Achievement,
  Education,
  Experience,
  Project,
  Publication,
  ResearchProject,
  TimelineEntry,
} from '@portfolio/domain';
import { describe, expect, it } from 'vitest';
import { buildTimeline, groupTimeline, timelineSources } from '@/lib/timeline';

const timeAware = {
  startDate: '2020-01-01',
  endDate: null,
  isCurrent: false,
  displayOrder: 0,
  visibility: 'PUBLIC' as const,
  isFeatured: false,
  evidenceUrl: null,
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
};

const organization = { id: 'org-1', name: 'Example University', slug: 'example', url: null };

describe('timeline composition (§10)', () => {
  it('merges every record source once, with a link where one exists', () => {
    const education = [
      {
        ...timeAware,
        id: 'edu-1',
        degreeName: 'BSc',
        fieldOfStudy: 'CS',
        institution: organization,
      },
    ] as unknown as Education[];
    const experience = [
      { ...timeAware, id: 'exp-1', roleTitle: 'Engineer', organization },
    ] as unknown as Experience[];
    const research = [
      {
        ...timeAware,
        id: 'res-1',
        title: 'Graph retrieval',
        slug: 'graph-retrieval',
        summary: 'Summary',
        organization,
      },
    ] as unknown as ResearchProject[];
    const projects = [
      {
        ...timeAware,
        id: 'proj-1',
        title: 'Portfolio',
        slug: 'portfolio',
        summary: null,
        organization,
      },
    ] as unknown as Project[];
    const publications = [
      {
        ...timeAware,
        id: 'pub-1',
        title: 'A paper',
        venue: 'Journal',
        publisher: null,
      },
    ] as unknown as Publication[];
    const achievements = [
      {
        ...timeAware,
        id: 'ach-1',
        title: 'Award',
        description: 'Won',
        organization,
      },
    ] as unknown as Achievement[];
    const milestones = [
      {
        ...timeAware,
        id: 'ms-1',
        title: 'Moved country',
        summary: null,
        category: 'Life',
        organization: null,
      },
    ] as unknown as TimelineEntry[];

    const sources = timelineSources({
      education,
      experience,
      research,
      projects,
      publications,
      achievements,
      milestones,
    });

    expect(sources).toHaveLength(7);
    expect(sources.find((source) => source.kind === 'RESEARCH')?.href).toBe(
      '/research/graph-retrieval',
    );
    expect(sources.find((source) => source.kind === 'PROJECT')?.href).toBe('/projects/portfolio');
    expect(sources.find((source) => source.kind === 'EDUCATION')?.subtitle).toBe(
      'CS · Example University',
    );
    expect(sources.find((source) => source.kind === 'MILESTONE')?.subtitle).toBe('Life');
  });

  it('sorts newest first and puts undated records after dated ones', () => {
    const nodes = buildTimeline([
      { id: 'a', kind: 'PROJECT', title: 'Older', startDate: '2019-01-01' },
      { id: 'b', kind: 'PROJECT', title: 'Newer', startDate: '2024-01-01' },
      { id: 'c', kind: 'MILESTONE', title: 'Undated', startDate: null, endDate: null },
    ]);

    expect(nodes.map((node) => node.title)).toEqual(['Newer', 'Older', 'Undated']);
  });

  it('formats the period and keeps the year for grouping', () => {
    const nodes = buildTimeline(
      [{ id: 'a', kind: 'EXPERIENCE', title: 'Role', startDate: '2021-03-01', isCurrent: true }],
      { presentLabel: 'Present' },
    );

    expect(nodes[0]?.period).toBe('Mar 2021 – Present');
    expect(nodes[0]?.year).toBe(2021);
    expect(nodes[0]?.id).toBe('EXPERIENCE:a');
  });

  it('groups consecutive nodes by year and collects undated nodes last', () => {
    const nodes = buildTimeline([
      { id: 'a', kind: 'PROJECT', title: 'B', startDate: '2024-02-01' },
      { id: 'b', kind: 'PROJECT', title: 'A', startDate: '2024-01-01' },
      { id: 'c', kind: 'PROJECT', title: 'C', startDate: '2022-01-01' },
      { id: 'd', kind: 'PROJECT', title: 'D', startDate: null },
    ]);

    const groups = groupTimeline(nodes);

    expect(groups.map((group) => group.year)).toEqual([2024, 2022, null]);
    expect(groups[0]?.nodes.map((node) => node.title)).toEqual(['B', 'A']);
  });
});
