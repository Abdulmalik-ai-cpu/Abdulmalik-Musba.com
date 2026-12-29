import type { Article, Project, Publication, ResearchProject } from '@portfolio/domain';
import { describe, expect, it } from 'vitest';
import {
  toArticleCard,
  toProjectCard,
  toPublicationCard,
  toResearchCard,
} from '@/lib/public-presenters';

const base = {
  startDate: '2023-01-01',
  endDate: null,
  isCurrent: false,
  displayOrder: 0,
  visibility: 'PUBLIC' as const,
  isFeatured: false,
  evidenceUrl: null,
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
};

describe('card presenters (§75)', () => {
  it('links a project card to its public page', () => {
    const project = {
      ...base,
      id: 'p1',
      title: 'Ephemeral RAG',
      slug: 'ephemeral-rag',
      summary: 'A retrieval system.',
      description: null,
      roleTitle: 'Lead engineer',
      repositoryUrl: null,
      liveUrl: null,
      outcome: null,
      lessonsLearned: null,
      organization: null,
      technologies: ['TypeScript', 'PostgreSQL', 'Redis', 'Docker', 'Node', 'SQL', 'Extra'],
      research: [],
      publications: [],
    } as unknown as Project;

    const card = toProjectCard(project);

    expect(card.href).toBe('/projects/ephemeral-rag');
    expect(card.external).toBe(false);
    expect(card.eyebrow).toBe('Lead engineer');
    expect(card.tags).toHaveLength(6);
    expect(card.summary).toBe('A retrieval system.');
  });

  it('links a publication card to its DOI and marks it external', () => {
    const publication = {
      ...base,
      id: 'pub1',
      title: 'Retrieval at the edge',
      slug: 'retrieval-at-the-edge',
      publicationType: 'CONFERENCE_PAPER',
      venue: 'NeurIPS',
      publisher: null,
      doi: '10.1000/xyz',
      abstract: 'Abstract text',
      keywords: ['retrieval'],
      authors: ['A. Musba'],
      citationText: null,
      externalUrl: null,
      documentId: null,
    } as unknown as Publication;

    const card = toPublicationCard(publication);

    expect(card.href).toBe('/publications/retrieval-at-the-edge');
    expect(card.external).toBe(false);
    expect(card.eyebrow).toBe('Conference paper');
    expect(card.meta).toBe('NeurIPS · 2023');
  });

  it('still links the detail page when there is no DOI', () => {
    const publication = {
      ...base,
      id: 'pub2',
      title: 'Preprint',
      slug: 'preprint',
      publicationType: 'PREPRINT',
      venue: null,
      publisher: 'arXiv',
      doi: null,
      abstract: null,
      keywords: [],
      authors: [],
      citationText: null,
      externalUrl: 'https://arxiv.org/abs/1234',
      documentId: null,
    } as unknown as Publication;

    const card = toPublicationCard(publication);

    expect(card.href).toBe('/publications/preprint');
    expect(card.external).toBe(false);
    expect(card.meta).toBe('arXiv · 2023');
  });

  it('links the detail page even when there is no external target', () => {
    const publication = {
      ...base,
      id: 'pub3',
      title: 'Dataset',
      slug: 'dataset',
      publicationType: 'DATASET',
      venue: null,
      publisher: null,
      doi: null,
      abstract: null,
      keywords: [],
      authors: [],
      citationText: null,
      externalUrl: null,
      documentId: null,
    } as unknown as Publication;

    const card = toPublicationCard(publication);

    expect(card.href).toBe('/publications/dataset');
    expect(card.external).toBe(false);
  });

  it('shows the reading time on an article card', () => {
    const article = {
      ...base,
      id: 'a1',
      title: 'Notes on retrieval',
      slug: 'notes-on-retrieval',
      excerpt: 'Short excerpt',
      contentMd: 'Body',
      publishState: 'PUBLISHED',
      scheduledFor: null,
      publishedAt: '2024-05-02T10:00:00.000Z',
      readingMinutes: 7,
      coverMedia: null,
    } as unknown as Article;

    const card = toArticleCard(article);

    expect(card.href).toBe('/writing/notes-on-retrieval');
    expect(card.meta).toBe('2 May 2024 · 7 min read');
  });

  it('uses research areas as the eyebrow on a research card', () => {
    const research = {
      ...base,
      id: 'r1',
      title: 'Graph retrieval',
      slug: 'graph-retrieval',
      summary: null,
      description: null,
      researchQuestion: 'How do graphs help?',
      methodology: null,
      outcome: null,
      organization: null,
      researchAreas: [
        { id: 'area-1', name: 'Retrieval', slug: 'retrieval' },
        { id: 'area-2', name: 'Graphs', slug: 'graphs' },
      ],
    } as unknown as ResearchProject;

    const card = toResearchCard(research);

    expect(card.href).toBe('/research/graph-retrieval');
    expect(card.eyebrow).toBe('Retrieval · Graphs');
    expect(card.summary).toBe('How do graphs help?');
  });
});
